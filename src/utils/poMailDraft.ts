export interface MailAttachmentFile {
  fileName: string;
  mimeType: string;
  blob: Blob;
}

export interface PoMailDraftInput {
  to: string;
  cc: string;
  subject: string;
  body: string;
  attachments: MailAttachmentFile[];
}

function normalizeEmailList(raw: string): string {
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(', ');
}

function encodeHeaderUtf8IfNeeded(value: string): string {
  if (!value) return '';
  // Pure printable ASCII needs no MIME Q/B encoding
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value.replace(/[\r\n]+/g, ' ').trim();
  }
  const bytes = new TextEncoder().encode(value.replace(/[\r\n]+/g, ' ').trim());
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function bytesToWrappedBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  const b64 = btoa(binary);
  return b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

function sanitizeAttachmentFileName(name: string): string {
  return (name || 'attachment.bin').replace(/["\r\n\\/]+/g, '_');
}

/**
 * Generates an RFC 2822 .eml Unsent Draft file (X-Unsent: 1) containing
 * To, Cc, Subject, UTF-8 plain text body, and real Base64-encoded PDF/layout attachments.
 * Opening the downloaded .eml opens directly in Outlook / Windows Mail / Thunderbird as a ready draft.
 */
export async function buildPoDraftEmlBlob(input: PoMailDraftInput): Promise<Blob> {
  const boundary = `----=_MainettiERP_Draft_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const toHeader = normalizeEmailList(input.to);
  const ccHeader = normalizeEmailList(input.cc);
  const subjectHeader = encodeHeaderUtf8IfNeeded(input.subject);

  const lines: string[] = [
    'X-Unsent: 1',
    `Date: ${new Date().toUTCString()}`,
    `MIME-Version: 1.0`,
  ];
  if (toHeader) lines.push(`To: ${toHeader}`);
  if (ccHeader) lines.push(`Cc: ${ccHeader}`);
  lines.push(`Subject: ${subjectHeader}`);
  lines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
  lines.push('');
  lines.push('This is a multi-part message in MIME format.');
  lines.push('');

  // Text body part
  const bodyNormalized = (input.body || '').replace(/\r?\n/g, '\r\n');
  const bodyBytes = new TextEncoder().encode(bodyNormalized);
  lines.push(`--${boundary}`);
  lines.push('Content-Type: text/plain; charset="UTF-8"');
  lines.push('Content-Transfer-Encoding: base64');
  lines.push('');
  lines.push(bytesToWrappedBase64(bodyBytes));
  lines.push('');

  // Attachment parts
  for (const att of input.attachments) {
    const safeName = sanitizeAttachmentFileName(att.fileName);
    const encodedName = encodeHeaderUtf8IfNeeded(safeName);
    const buf = new Uint8Array(await att.blob.arrayBuffer());
    const mime = att.mimeType || 'application/octet-stream';
    lines.push(`--${boundary}`);
    lines.push(`Content-Type: ${mime}; name="${encodedName}"`);
    lines.push('Content-Transfer-Encoding: base64');
    lines.push(`Content-Disposition: attachment; filename="${encodedName}"`);
    lines.push('');
    lines.push(bytesToWrappedBase64(buf));
    lines.push('');
  }

  lines.push(`--${boundary}--`);
  lines.push('');

  return new Blob([lines.join('\r\n')], { type: 'message/rfc822' });
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function buildPoGmailComposeUrl(input: {
  to: string;
  cc: string;
  subject: string;
  body: string;
}): string {
  const params = new URLSearchParams();
  params.set('view', 'cm');
  params.set('fs', '1');
  const to = normalizeEmailList(input.to);
  const cc = normalizeEmailList(input.cc);
  if (to) params.set('to', to);
  if (cc) params.set('cc', cc);
  if (input.subject.trim()) params.set('su', input.subject.trim());
  if (input.body.trim()) params.set('body', input.body);
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export function buildPoMailtoUrl(input: {
  to: string;
  cc: string;
  subject: string;
  body: string;
}): string {
  const params = new URLSearchParams();
  const cc = normalizeEmailList(input.cc);
  if (cc) params.set('cc', cc);
  if (input.subject.trim()) params.set('subject', input.subject.trim());
  if (input.body.trim()) params.set('body', input.body);
  const query = params.toString().replace(/\+/g, '%20');
  const toEncoded = input.to
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((addr) => encodeURIComponent(addr))
    .join(',');
  return `mailto:${toEncoded}?${query}`;
}
