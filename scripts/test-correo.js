// Prueba rapida del correo: npm run test-correo -- tu correo
// (Solo sirve para comprobar que la API key funciona. El servidor envía los codigos solo.)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });

const { BREVO_API_KEY, MAIL_FROM_EMAIL } = process.env;
const MAIL_FROM_NAME = process.env.MAIL_FROM_NAME || 'COOPBARAHONA';

if (!BREVO_API_KEY || !MAIL_FROM_EMAIL) {
  console.error('❌ Falta .env o BREVO_API_KEY / MAIL_FROM_EMAIL. Complétalos en el .env.');
  process.exit(1);
}

const destino = process.argv[2] || MAIL_FROM_EMAIL;

(async () => {
  try {
    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: MAIL_FROM_NAME, email: MAIL_FROM_EMAIL },
        to: [{ email: destino }],
        subject: 'Prueba COOPBARAHONA',
        textContent: 'Si lees esto, el correo funciona.'
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.message || `Brevo respondió ${resp.status}`);
    console.log(`✅ Correo de prueba enviado a ${destino} (revisa también spam).`);
  } catch (e) {
    console.error('❌ Falló:', e.message);
    if (/sender|not valid|not verified|unauthorized|key/i.test(e.message)) {
      console.error('   → Revisa que la API key sea correcta y que MAIL_FROM_EMAIL sea un remitente verificado en Brevo (Senders, Domains & Dedicated IPs → Senders).');
    }
  }
})();
