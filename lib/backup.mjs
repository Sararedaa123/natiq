// Builds a backup of every sign (all recordings) and emails it to the owner as compressed .json.gz file(s).
import zlib from 'node:zlib';

export async function sendBackup({ store, mailer, to, partBytes = 24_000_000, now = new Date() }) {
  const day = now.toISOString().slice(0, 10);
  const parts = []; let cur = {}, curBytes = 0, total = 0, clips = 0, after = '';
  for (;;) {
    const page = await store.listSigns({ lang: null, after, full: true, maxBytes: 3_000_000 });
    for (const [name, s] of Object.entries(page.signs)) {
      const size = JSON.stringify(s).length;
      if (curBytes > 0 && curBytes + size > partBytes) { parts.push(cur); cur = {}; curBytes = 0; }
      cur[name] = s; curBytes += size; total++; clips += (s.clips || []).length;
    }
    if (!page.next || page.next <= after) break; after = page.next;
  }
  if (Object.keys(cur).length || !parts.length) parts.push(cur);
  const files = parts.map((signs, i) => ({
    filename: `natiq-backup-${day}${parts.length > 1 ? `-part${i + 1}of${parts.length}` : ''}.json.gz`,
    content: zlib.gzipSync(Buffer.from(JSON.stringify({ signs, exportedAt: now.toISOString(), part: i + 1, of: parts.length }))),
  }));
  // one email per part keeps every message well under Gmail's 25 MB limit
  for (let i = 0; i < files.length; i++) {
    await mailer.send({
      to, attachments: [files[i]],
      subject: `Natiq backup ${day}` + (files.length > 1 ? ` (part ${i + 1} of ${files.length})` : ''),
      text: `Natiq backup of ${day}.\nSigns in this backup: ${total}${files.length > 1 ? ' (spread over ' + files.length + ' emails)' : ''}. Recordings: ${clips}.\n\nTo restore: Admin page -> Backup -> Import, and choose the attached file(s). You can select all parts at once. You do not need to unzip them.\n`,
    });
  }
  return { parts: files.length, signs: total, clips, bytes: files.reduce((a, f) => a + f.content.length, 0) };
}
