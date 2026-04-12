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
    const bearer = auth?.startsWith('Bearer ') ? auth.slice(7) : undefined;
    if (!bearer) {
      res.status(401).json({
        error: 'Access key required',
        code: 'KEY_REQUIRED',
        hint: 'Enter the value of REMOTE_DB_FETCH_SECRET in the access key field.',
      });
      return;
    }
    if (bearer !== sharedSecret) {
      res.status(401).json({
        error: 'Incorrect access key',
        code: 'KEY_INVALID',
        hint: 'The key you entered does not match REMOTE_DB_FETCH_SECRET on Vercel.',
      });
      return;
    }
  }

  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.GITHUB_REPO_OWNER?.trim();
  const repo = process.env.GITHUB_REPO_NAME?.trim();
  const filePath = process.env.GITHUB_DB_FILE_PATH?.trim();

  const missingConfig: string[] = [];
  if (!token) missingConfig.push('GITHUB_TOKEN');
  if (!owner) missingConfig.push('GITHUB_REPO_OWNER');
  if (!repo) missingConfig.push('GITHUB_REPO_NAME');
  if (!filePath) missingConfig.push('GITHUB_DB_FILE_PATH');

  if (missingConfig.length > 0) {
    res.status(503).json({
      error: 'Remote database fetch is not configured',
      missingConfig,
    });
    return;
  }

  const pathEncoded = segments(filePath);
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${pathEncoded}`;

  console.log('[remote-db] fetching', {
    owner,
    repo,
    pathFromEnv: filePath,
    pathEncoded,
    contentsApiUrl: apiUrl,
  });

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
    console.log('[remote-db] GitHub error', {
      githubStatus: ghRes.status,
      contentsApiUrl: apiUrl,
      detailPreview: detail.slice(0, 200),
    });
    res.status(502).json({
      error: 'Could not read file from GitHub',
      githubStatus: ghRes.status,
      detail,
      request: {
        owner,
        repo,
        path: filePath,
        pathEncoded,
        contentsApiUrl: apiUrl,
      },
    });
    return;
  }

  const buf = Buffer.from(await ghRes.arrayBuffer());
  const baseName = filePath.split('/').filter(Boolean).pop() ?? 'remote.sqlite';

  console.log('[remote-db] OK', {
    owner,
    repo,
    pathFromEnv: filePath,
    contentsApiUrl: apiUrl,
    bytes: buf.length,
  });

  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${baseName.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).send(buf);
}
