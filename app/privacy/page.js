import Legal from '../Legal';

export const metadata = { title: 'Privacy policy · Baddie Planner' };

export default function Privacy() {
  return (
    <Legal title="Privacy policy">
      <p>Baddie Planner is a task planner for virtual assistants. This page explains what we store and how we use your Google data.</p>
      <h2>What we store</h2>
      <ul>
        <li>Your name, email and a securely hashed password (we never store the password itself).</li>
        <li>The clients, projects, goals, tasks, checklists, labels and time entries you create.</li>
        <li>If you connect Google: your Google email address and a token that lets the planner act on the permissions you approved. You can disconnect at any time in Settings, which revokes the token.</li>
      </ul>
      <h2>How we use Google data</h2>
      <ul>
        <li><strong>Gmail (read):</strong> we only look for new emails from the sender addresses you list on each client, and we only read their sender, subject, date and short preview so you can turn them into tasks. We never read other emails, and we never store full email bodies.</li>
        <li><strong>Gmail (send):</strong> used only to send task notifications (assigned, due tomorrow, overdue) to the people you choose.</li>
        <li><strong>Google Drive:</strong> limited to files and folders the planner itself creates. It creates a "Baddie Planner" folder with one folder per client and saves the files you upload to tasks there. It cannot see your other Drive files.</li>
      </ul>
      <p>Baddie Planner's use and transfer of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements. We do not sell your data, use it for advertising, or use it to train AI models, and no person reads your Google data.</p>
      <h2>Your choices</h2>
      <p>You can disconnect Google in Settings at any time, and remove access from your Google Account at <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>. To delete your account and all of its data, email the support address below.</p>
      <h2>Contact</h2>
      <p>Questions or deletion requests: <a href="mailto:hazelgohighlevel@gmail.com">hazelgohighlevel@gmail.com</a></p>
    </Legal>
  );
}
