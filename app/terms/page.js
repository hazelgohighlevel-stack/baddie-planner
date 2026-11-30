import Legal from '../Legal';

export const metadata = { title: 'Terms of service · Baddie Planner' };

export default function Terms() {
  return (
    <Legal title="Terms of service">
      <p>By creating a Baddie Planner account you agree to these terms.</p>
      <ul>
        <li>Baddie Planner is provided as is, without warranties. Keep your own copies of anything important.</li>
        <li>You are responsible for the content you add and for having permission to manage your clients' information and emails.</li>
        <li>Keep your password safe. You are responsible for activity on your account.</li>
        <li>Do not use the planner to send spam or for anything unlawful. We may suspend accounts that do.</li>
        <li>We may update the planner and these terms. Continuing to use it means you accept the changes.</li>
        <li>You can stop using the planner and ask us to delete your account at any time.</li>
      </ul>
      <p>See also our <a href="/privacy">privacy policy</a>. Contact: <a href="mailto:hazelgohighlevel@gmail.com">hazelgohighlevel@gmail.com</a></p>
    </Legal>
  );
}
