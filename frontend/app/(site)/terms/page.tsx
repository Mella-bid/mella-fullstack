import type { Metadata } from 'next';
import { LegalPage } from '@/components/landing/legal';
import { SUPPORT_EMAIL } from '@/lib/utils';

export const metadata: Metadata = { title: 'Terms of use' };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated="18 November 2026">
      <h2>1. Who can use Mella</h2>
      <p>You must be at least 18 years old and able to enter into a binding agreement. You are responsible for the accuracy of the details you give when you create an account.</p>

      <h2>2. Your account</h2>
      <ul>
        <li>Keep your password private. You are responsible for activity that happens through your account.</li>
        <li>Each person may hold one account. Your email address, phone number and Telegram username can each be linked to one account only.</li>
        <li>You can change your details in your account settings. Changing your email or phone number requires your current password.</li>
        <li>We may pause or close accounts that are used to break these terms, or that put other users or Mella at risk.</li>
      </ul>

      <h2>3. Auctions and registration fees</h2>
      <p>To take part in an auction you pay that auction&rsquo;s fixed registration fee. Each auction states its starting bid, registration fee, minimum number of registrations and dates before you register.</p>
      <ul>
        <li>If an auction does not reach its minimum number of verified registrations, it is cancelled and every registration fee for that auction is refunded.</li>
        <li>If it reaches the minimum, bidding opens for registered participants. The highest valid bid wins, and the winner pays the winning bid.</li>
        <li>Specific rules for each auction are shown on that auction&rsquo;s page and form part of these terms for that auction.</li>
      </ul>

      <h2>4. Payments</h2>
      <p>All prices are in Ethiopian birr (ETB). At launch, payments are confirmed manually by our team. A registration is confirmed only after your payment is verified. We will tell you in your Mella notifications when it is.</p>

      <h2>5. Acceptable use</h2>
      <p>Do not use Mella to commit fraud, interfere with other users&rsquo; bids, create accounts to evade a suspension, attempt to access other people&rsquo;s accounts, or disrupt the service.</p>

      <h2>6. Availability</h2>
      <p>Mella is in early access. Some features described on our website are still being built and are marked &ldquo;Coming soon&rdquo;. We work to keep the service available but cannot promise it will always be uninterrupted.</p>

      <h2>7. Liability</h2>
      <p>To the extent allowed by law, Mella is not liable for indirect or consequential losses. Nothing in these terms limits rights you have under applicable consumer-protection law.</p>

      <h2>8. Changes</h2>
      <p>We may update these terms as Mella grows. If a change is significant, we will notify you in the app before it takes effect.</p>

      <h2>9. Governing law</h2>
      <p>These terms are governed by the laws that apply in Ethiopia. This section will be confirmed by legal counsel before launch.</p>

      <h2>10. Contact</h2>
      <p>Questions about these terms: <a className="font-semibold text-blue-700 underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </LegalPage>
  );
}
