/**
 * Vercel serverless: fetches a SQLite file from a private GitHub repo using
 * GITHUB_TOKEN (set only in Vercel → Environment Variables, never in the client).
 *
 * Required env: GITHUB_TOKEN, GITHUB_REPO_OWNER, GITHUB_REPO_NAME, GITHUB_DB_FILE_PATH
 * Optional: REMOTE_DB_FETCH_SECRET — if set, client must send Authorization: Bearer <secret>
 *
 * Hobby tier has a small max response size (~4.5 MB); larger DBs need Pro or local upload.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';

function segments(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join('/');
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const sharedSecret = process.env.REMOTE_DB_FETCH_SECRET;
  if (sharedSecret) {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${sharedSecret}`) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
  }

  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.GITHUB_REPO_OWNER;
  const repo = process.env.GITHUB_REPO_NAME;
  const filePath = process.env.GITHUB_DB_FILE_PATH;

  if (!token || !owner || !repo || !filePath) {
    res.status(503).json({ error: 'Remote database fetch is not configured' });
    return;
  }

  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${segments(filePath)}`;
  const ghRes = await fetch(apiUrl, {
    headers: {
      Accept: 'application/vnd.github.raw',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'data-visualizer-vercel',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });

  if (!ghRes.ok) {
    const detail = (await ghRes.text()).slice(0, 800);
    res.status(502).json({
      error: 'Could not read file from GitHub',
      status: ghRes.status,
      detail,
    });
    return;
  }

  const buf = Buffer.from(await ghRes.arrayBuffer());
  const baseName = filePath.split('/').filter(Boolean).pop() ?? 'remote.sqlite';

  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${baseName.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).send(buf);
}
