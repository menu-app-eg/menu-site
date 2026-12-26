'use strict';
// Durable storage on GitHub itself: the menu document and uploaded images live in
// the repo, written through the Contents API. No redeploy is needed for an edit,
// because the app reads the file at boot instead of from the build.
const API = 'https://api.github.com';

const TOKEN = process.env.GITHUB_TOKEN || '';
const REPO = process.env.GITHUB_REPO || '';
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const MENU_PATH = process.env.GITHUB_MENU_PATH || 'data/live.json';
const UP_DIR = 'data/uploads';

const enabled = !!(TOKEN && REPO);

function headers() {
  return {
    Authorization: 'Bearer ' + TOKEN,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'menu-site',
    'Content-Type': 'application/json',
  };
}

async function getFile(filePath) {
  const url = `${API}/repos/${REPO}/contents/${encodeURI(filePath)}?ref=${encodeURIComponent(BRANCH)}`;
  const r = await fetch(url, { headers: headers() });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`github read ${filePath}: ${r.status} ${await r.text()}`);
  const j = await r.json();
  return { sha: j.sha, buf: Buffer.from(j.content || '', 'base64') };
}

async function putFile(filePath, buf, message, sha) {
  const body = {
    message,
    content: buf.toString('base64'),
    branch: BRANCH,
  };
  if (sha) body.sha = sha;
  const r = await fetch(`${API}/repos/${REPO}/contents/${encodeURI(filePath)}`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const e = new Error(`github write ${filePath}: ${r.status} ${await r.text()}`);
    e.status = r.status;
    throw e;
  }
  const j = await r.json();
  return j.content && j.content.sha;
}

let menuSha = null;

async function load() {
  const hit = await getFile(MENU_PATH);
  if (!hit) return null;
  menuSha = hit.sha;
  return JSON.parse(hit.buf.toString('utf8'));
}

let chain = Promise.resolve();
function save(data) {
  chain = chain
    .then(async () => {
      const buf = Buffer.from(JSON.stringify(data, null, 1), 'utf8');
      try {
        menuSha = await putFile(MENU_PATH, buf, 'menu: update', menuSha);
      } catch (e) {
        if (e.status === 409) {
          const fresh = await getFile(MENU_PATH);
          menuSha = fresh ? fresh.sha : null;
          menuSha = await putFile(MENU_PATH, buf, 'menu: update', menuSha);
        } else {
          throw e;
        }
      }
    })
    .catch((e) => console.error('github save failed:', e.message));
  return chain;
}

async function flush() {
  await chain;
}

async function putUpload(name, mime, buf) {
  await putFile(`${UP_DIR}/${name}`, buf, `menu: image ${name}`);
}

async function getUpload(name) {
  const hit = await getFile(`${UP_DIR}/${name}`);
  if (!hit) return null;
  return { data: hit.buf.toString('base64') };
}

module.exports = { enabled, load, save, flush, putUpload, getUpload, repo: REPO, branch: BRANCH };
