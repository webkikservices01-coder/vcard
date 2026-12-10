import LegalLayout from './LegalLayout';
import { COMPANY } from '../../components/PublicFooter';

// Public page that explains how to delete an Aicardly account. Google Play asks every app with
// sign-up for a web link like this one (for people who no longer have the app installed).
const H2 = ({ children }) => (
  <h2 style={{ color: 'var(--surface-text)' }}>{children}</h2>
);

const DeleteAccount = () => (
  <LegalLayout title="Delete your Aicardly account" updated="18 November 2026">
    <p>
      You can delete your Aicardly account (operated by <strong>{COMPANY.name}</strong>) at any time,
      from the app or the website. You don&apos;t have to contact us.
    </p>

    <H2>1. Delete it yourself (fastest)</H2>
    <ol>
      <li>Sign in to the Aicardly app, or at <a href="/login">aicardly.com/login</a>.</li>
      <li>Open the menu and tap your profile picture, then <strong>My Profile</strong>.</li>
      <li>Scroll to <strong>Delete account</strong>, type <strong>DELETE</strong> and tap <strong>Delete my account</strong>.</li>
    </ol>
    <p>
      Your account closes at once. You are signed out on every device and your public card goes
      offline.
    </p>

    <H2>2. Ask us to delete it</H2>
    <p>
      Can&apos;t sign in? Email <a href={`mailto:${COMPANY.privacyEmail}?subject=Delete%20my%20Aicardly%20account`}>{COMPANY.privacyEmail}</a>{' '}
      from the email address on your account, with the subject &quot;Delete my Aicardly account&quot;. We
      confirm it is you and delete the account within 7 days.
    </p>

    <H2>3. What is deleted, and what is kept</H2>
    <ul>
      <li><strong>Deleted:</strong> your profile, your cards and everything on them (photos, products,
        portfolio, gallery, testimonials, enquiries, AI assistant settings and chats) and your visitor
        statistics. They are erased within 90 days of the request.</li>
      <li><strong>Kept:</strong> payment and invoice records (order number, amount, date, GST details).
        Indian tax law requires us to keep these for up to 8 years.</li>
    </ul>
    <p>
      For more, see our <a href="/privacy-policy">Privacy Policy</a>.
    </p>
  </LegalLayout>
);

export default DeleteAccount;
