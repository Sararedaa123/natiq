// Sends email through Gmail (app password). If Gmail is not configured, the message is printed to the console instead.
export function createMailer(env) {
  const user = env.GMAIL_USER, pass = env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    return { enabled: false, async send(m) { console.log('[email not configured] To: ' + m.to + '\nSubject: ' + m.subject + '\n' + m.text + (m.attachments ? '\n(attachments: ' + m.attachments.map(a => a.filename + ' ' + a.content.length + ' bytes').join(', ') + ')' : '') + '\n'); } };
  }
  let tr;
  return {
    enabled: true,
    async send({ to, subject, text, html, attachments }) {
      if (!tr) {
        const nm = (await import('nodemailer')).default;
        tr = nm.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 45000 });
      }
      await tr.sendMail({ from: 'Natiq <' + user + '>', to, subject, text, html, attachments });
    },
  };
}
