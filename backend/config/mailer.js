import { supabase } from './supabase.js';

export async function sendMail({ to, subject, html, text }) {
  // No external SMTP required: log verification/reset links and optionally trigger Supabase Auth emailer
  console.log('\n[SKILLSWAP MAILER]');
  console.log(`  To:      ${to}`);
  console.log(`  Subject: ${subject}`);
  console.log(`  Details: ${text || html}\n`);

  if (process.env.SUPABASE_URL && !process.env.SUPABASE_URL.includes('placeholder')) {
    try {
      if (subject.toLowerCase().includes('reset')) {
        await supabase.auth.resetPasswordForEmail(to, {
          redirectTo: `${process.env.FRONTEND_URL || 'http://127.0.0.1:5500'}/auth.html`
        });
      }
    } catch {
      // Non-blocking fallback: console preview remains available
    }
  }

  return { deliveredVia: 'supabase/console' };
}
