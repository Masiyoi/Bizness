const db = require('../config/db');
const cloudinary = require('../config/cloudinary');
const { renderCampaignEmail, sendCampaign, sendCampaignTest } = require('../services/subscriberEmail');

// ---- Edit these if your storefront routes differ --------------------------
const PRODUCT_PATH = '/product/';   // product page route, e.g. /product/12
const USE_HASH_ROUTER = true;       // storefront uses HashRouter (/#/...)
const MAX_PRODUCTS = 8;
// ---------------------------------------------------------------------------

const SITE = () => (process.env.CLIENT_URL || 'https://plugwalk.co').replace(/\/+$/, '');
let sending = false; // blocks a second send while one is running

const httpError = (status, msg) => Object.assign(new Error(msg), { status });
const fail = (res, err) => {
  if (!err.status) console.error('[CAMPAIGN]', err);
  res.status(err.status || 500).json({ msg: err.status ? err.message : 'Something went wrong.' });
};

const slugify = (s) =>
  String(s || 'campaign').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'campaign';

// UTMs go BEFORE the hash so analytics / Meta Pixel can read them from location.search
const utm = (slug) => `utm_source=email&utm_medium=newsletter&utm_campaign=${encodeURIComponent(slug)}`;
const homeUrl = (slug) => (USE_HASH_ROUTER ? `${SITE()}/?${utm(slug)}#/` : `${SITE()}/?${utm(slug)}`);
const productUrl = (id, slug) =>
  USE_HASH_ROUTER
    ? `${SITE()}/?${utm(slug)}#${PRODUCT_PATH}${id}`
    : `${SITE()}${PRODUCT_PATH}${id}?${utm(slug)}`;

// Email clients can't show webp/avif, so ask Cloudinary for a 4:5 jpg
const emailImage = (url) => {
  if (!url) return '';
  if (url.includes('res.cloudinary.com') && url.includes('/upload/')) {
    return url.replace('/upload/', '/upload/w_480,h_600,c_pad,b_white,f_jpg,q_auto/');
  }
  return url;
};

const pickUrl = (v) => (!v ? '' : typeof v === 'string' ? v : v.url || v.secure_url || v.image_url || '');
const firstImage = (row) => {
  let imgs = row.images;
  if (typeof imgs === 'string') {
    try { imgs = JSON.parse(imgs); } catch (e) { imgs = [imgs]; }
  }
  if (typeof imgs === 'string') imgs = [imgs];
  return pickUrl(row.image) || pickUrl(row.image_url) || pickUrl(row.thumbnail) ||
    (Array.isArray(imgs) ? pickUrl(imgs[0]) : '');
};

const loadProducts = async (items, slug) => {
  const ids = items.map((i) => parseInt(i.id, 10)).filter(Number.isInteger);
  if (!ids.length) return [];
  const { rows } = await db.query('SELECT * FROM products WHERE id = ANY($1::bigint[])', [ids]);
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  return items
    .map((i) => {
      const r = byId.get(String(i.id));
      if (!r) return null;
      const price = Number(r.price);
      const sale = Number(i.salePrice);
      return {
        id: r.id,
        name: r.name || r.title || `Product ${r.id}`,
        price,
        salePrice: sale > 0 && sale < price ? sale : null, // admin-set campaign price
        image: emailImage(firstImage(r)),
        url: productUrl(r.id, slug),
      };
    })
    .filter(Boolean);
};

// ---- Campaign media (images/videos uploaded by the admin straight to Cloudinary) ----
const MAX_MEDIA = 6;
const UPLOAD_FOLDER = 'bizna_campaigns';

// Insert a Cloudinary transformation and force the file extension (emails need plain jpg/mp4)
const cldTransform = (url, type, transformation, ext) => {
  let out = url.replace(`/${type}/upload/`, `/${type}/upload/${transformation}/`);
  if (ext) out = out.replace(/\.[a-zA-Z0-9]+(\?.*)?$/, `.${ext}`);
  return out;
};
const isGif = (url) => /\.gif(\?.*)?$/i.test(url);

const buildMedia = (list, slug) => {
  const arr = Array.isArray(list) ? list : [];
  if (arr.length > MAX_MEDIA) throw httpError(400, `Max ${MAX_MEDIA} images/videos per email.`);
  const prefix = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/`;
  return arr.map((m) => {
    const url = String((m && m.url) || '');
    const type = m && m.type === 'video' ? 'video' : 'image';
    if (!url.startsWith(prefix) || !url.includes(`/${type}/upload/`)) {
      throw httpError(400, 'Media must be uploaded with the campaign uploader.');
    }
    const caption = String((m && m.caption) || '').trim().slice(0, 140);
    const link = String((m && m.link) || '').trim();
    const custom = /^https?:\/\//i.test(link) ? link : null;

    if (type === 'video') {
      const play = cldTransform(url, 'video', 'f_mp4,vc_h264,q_auto', 'mp4');
      const poster = cldTransform(url, 'video', 'so_1,w_1024,c_limit,q_auto,f_jpg', 'jpg');
      return { type, caption, image: poster, href: custom || play, watchHref: play };
    }
    const image = isGif(url) ? url : cldTransform(url, 'image', 'w_1024,c_limit,b_white,q_auto,f_jpg', 'jpg');
    return { type, caption, image, href: custom || homeUrl(slug) };
  });
};

// GET /api/admin/campaigns/upload-signature
// Short-lived signature so the browser can upload directly to Cloudinary.
exports.uploadSignature = (req, res) => {
  try {
    const timestamp = Math.round(Date.now() / 1000);
    const signature = cloudinary.utils.api_sign_request(
      { timestamp, folder: UPLOAD_FOLDER },
      process.env.CLOUDINARY_API_SECRET
    );
    res.json({
      cloudName: process.env.CLOUDINARY_CLOUD_NAME,
      apiKey: process.env.CLOUDINARY_API_KEY,
      timestamp,
      folder: UPLOAD_FOLDER,
      signature,
    });
  } catch (err) { fail(res, err); }
};

const buildContent = async (body, { requireSubject } = { requireSubject: true }) => {
  const b = body || {};
  const subject = String(b.subject || '').trim();
  const heading = String(b.heading || '').trim();
  if (requireSubject && !subject) throw httpError(400, 'Subject is required.');
  if (!heading) throw httpError(400, 'Heading is required.');
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length > MAX_PRODUCTS) throw httpError(400, `Max ${MAX_PRODUCTS} products per email.`);

  const slug = `${slugify(subject || heading)}-${new Date().toISOString().slice(0, 10)}`;
  const products = await loadProducts(items, slug);
  const media = buildMedia(b.media, slug);

  const offerText = String(b.offerText || '').trim();
  const offerCode = String(b.offerCode || '').trim();
  const btn = String(b.buttonUrl || '').trim();
  const intro = String(b.intro || '').trim();

  return {
    subject,
    content: {
      preheader: intro.slice(0, 110),
      eyebrow: String(b.eyebrow || '').trim() || 'New drop',
      heading,
      intro,
      products,
      media,
      offer: offerText || offerCode ? { text: offerText, code: offerCode } : null,
      buttonLabel: String(b.buttonLabel || '').trim() || 'Shop now',
      buttonUrl: /^https?:\/\//i.test(btn) ? btn : homeUrl(slug),
    },
  };
};

// GET /api/admin/campaigns
exports.list = async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT id, subject, recipient_count, sent_count, status, created_at FROM campaigns ORDER BY created_at DESC LIMIT 20'
    );
    res.json(rows);
  } catch (err) { fail(res, err); }
};

// GET /api/admin/campaigns/audience
exports.audience = async (req, res) => {
  try {
    const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM subscribers WHERE unsubscribed_at IS NULL');
    res.json({ count: rows[0].n });
  } catch (err) { fail(res, err); }
};

// POST /api/admin/campaigns/preview
exports.preview = async (req, res) => {
  try {
    const { content } = await buildContent(req.body, { requireSubject: false });
    res.json({ html: renderCampaignEmail({ ...content, unsubscribeUrl: '#' }) });
  } catch (err) { fail(res, err); }
};

// POST /api/admin/campaigns/test   { ...campaign, to }
exports.test = async (req, res) => {
  try {
    const to = String((req.body || {}).to || '').trim();
    if (!to.includes('@')) throw httpError(400, 'Enter a valid test email address.');
    const { subject, content } = await buildContent(req.body);
    await sendCampaignTest(subject, content, to);
    res.json({ msg: `Test sent to ${to}` });
  } catch (err) { fail(res, err); }
};

// POST /api/admin/campaigns/send
exports.send = async (req, res) => {
  if (sending) return res.status(409).json({ msg: 'A campaign is already sending. Wait for it to finish.' });
  try {
    const { subject, content } = await buildContent(req.body);
    const { rows: subs } = await db.query(
      'SELECT email, unsubscribe_token FROM subscribers WHERE unsubscribed_at IS NULL'
    );
    if (!subs.length) throw httpError(400, 'There are no active subscribers to send to.');

    const ins = await db.query(
      'INSERT INTO campaigns (subject, payload, recipient_count, status) VALUES ($1, $2, $3, $4) RETURNING id',
      [subject, JSON.stringify(req.body), subs.length, 'sending']
    );
    const id = ins.rows[0].id;

    // Respond now; Render would time out a long request. Sending continues in the background.
    res.status(202).json({ msg: `Sending to ${subs.length} subscriber${subs.length !== 1 ? 's' : ''}...`, id });

    sending = true;
    sendCampaign(subject, content, subs)
      .then(({ sent, failed }) =>
        db.query('UPDATE campaigns SET sent_count = $1, status = $2 WHERE id = $3',
          [sent, failed ? (sent ? 'partial' : 'failed') : 'sent', id]))
      .catch((err) => {
        console.error('[CAMPAIGN] send failed:', err.message);
        return db.query('UPDATE campaigns SET status = $1 WHERE id = $2', ['failed', id]);
      })
      .catch(() => {})
      .finally(() => { sending = false; });
  } catch (err) { fail(res, err); }
};
