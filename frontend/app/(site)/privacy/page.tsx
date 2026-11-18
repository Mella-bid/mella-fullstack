import type { Metadata } from 'next';
import { LegalPage } from '@/components/landing/legal';
import { SUPPORT_EMAIL } from '@/lib/utils';

export const metadata: Metadata = { title: 'Privacy policy' };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="18 November 2026">
      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details:</strong> your full name, email address, phone number and, if you choose to add it, your Telegram username.</li>
        <li><strong>Profile picture:</strong> only if you upload one. It is stored privately and is visible only to you.</li>
        <li><strong>Security records:</strong> when you sign in or change account details, we record the time, your IP address and a short description of your browser or device. This powers your activity feed and your list of signed-in devices.</li>
        <li><strong>Terms acceptance:</strong> the time you accepted our terms.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To create and protect your account and let you sign in.</li>
        <li>To show you your own activity, sessions and notifications.</li>
        <li>To detect and prevent abuse, such as repeated failed sign-ins.</li>
        <li>To run auctions and verify payments once those features launch.</li>
      </ul>
      <p>We do not sell your personal data.</p>

      <h2>How we protect it</h2>
      <p>Passwords are stored only as one-way hashes. Sign-in cookies are HTTP-only, so scripts on a page cannot read them. Refresh tokens are stored as hashes and replaced each time they are used. Access to the database is restricted to the Mella services that need it.</p>

      <h2>Cookies</h2>
      <p>Mella uses only the essential cookies needed to keep you signed in. We do not use advertising or analytics cookies.</p>
      <ul>
        <li><strong>mella_at:</strong> a short-lived sign-in cookie.</li>
        <li><strong>mella_rt:</strong> a cookie used only to renew your sign-in.</li>
        <li><strong>mella_auth:</strong> a marker that tells the site whether to send you to the sign-in page.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>We keep your account details while your account exists. Sign-in sessions expire automatically. Activity records are kept so you can review your account&rsquo;s history. Retention periods will be finalised before launch.</p>

      <h2>Your choices</h2>
      <p>You can update your name, email, phone number, Telegram username and profile picture at any time in your account settings, and you can sign out any device. To ask for a copy of your data or to close your account, contact us.</p>

      <h2>Contact</h2>
      <p>Privacy questions: <a className="font-semibold text-blue-700 underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </LegalPage>
  );
}
