import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { C, serif, sans } from '../theme';

const EFFECTIVE_DATE = 'January 15, 2027';

const h2 = { fontFamily: serif, fontSize: 22, color: C.text, marginBottom: 12, marginTop: 40 };
const p  = { fontSize: 15, color: '#4a4038', lineHeight: 1.85, marginBottom: 16, fontFamily: sans };
const ul = { fontSize: 15, color: '#4a4038', lineHeight: 1.85, paddingLeft: 24, marginBottom: 16, fontFamily: sans, listStyle: 'disc' };

export default function PrivacyPolicy() {
  return (
    <div style={{ background: C.bg }}>
      <Navbar />

      <div style={{ maxWidth: 760, margin: '0 auto', padding: '80px 24px 60px' }}>

        {/* Header */}
        <div style={{ marginBottom: 48 }}>
          <p style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, color: C.roseDark, textTransform: 'uppercase', marginBottom: 12, fontFamily: sans }}>Legal</p>
          <h1 style={{ fontFamily: serif, fontSize: 'clamp(32px, 5vw, 48px)', color: C.text, letterSpacing: -0.5, marginBottom: 16 }}>Privacy Policy</h1>
          <p style={{ fontSize: 14, color: C.muted, fontFamily: sans }}>Effective {EFFECTIVE_DATE}, or the day you agree to it in Aiden if that is sooner. Replaces the version dated July 5, 2026.</p>
        </div>

        <p style={p}>
          Aiden Caregiving, LLC ("we," "our," or "us") is committed to protecting the privacy of the caregivers and families who use our platform. This Privacy Policy explains what information we collect, how we use it, and the choices you have regarding your data.
        </p>
        <p style={p}>
          By using Aiden — whether through our mobile app or our website at aidencare.co — you agree to the practices described in this policy. If you do not agree, please do not use our services.
        </p>

        <h2 style={h2}>1. Information We Collect</h2>
        <p style={p}><strong>Account information.</strong> When you create an account, we collect your name and email address. Google Firebase, which runs our sign-in, stores your password in a scrambled form that we cannot read. You can also add a phone number and photo.</p>
        <p style={p}><strong>Care recipient information.</strong> You may choose to enter information about the people you care for. This can include their name, date of birth, sex, email, phone number, home or facility address, relationship to you, medical conditions, allergies, medications, mobility needs, insurance plans, insurance card photos and details (such as member ID, group number, and pharmacy numbers), care team, emergency contacts, photo, documents, and care notes. You provide this information voluntarily, and it is stored in your account. Please only enter information you have the right to share.</p>
        <p style={p}><strong>Appointment and scheduling data.</strong> We store the appointments, reminders, and calendar events you create within Aiden.</p>
        <p style={p}><strong>Communications with Ask Aiden.</strong> When you use our AI chat assistant, your messages and the responses are stored in your account. Section 6 explains what is sent to our AI provider.</p>
        <p style={p}><strong>Helpers.</strong> If you ask family or friends for help, we store the names you give them, your requests, and their answers.</p>
        <p style={p}><strong>Accounts you connect.</strong> Connecting another account is optional, and you can disconnect it at any time.</p>
        <ul style={ul}>
          <li><strong>Google Calendar:</strong> Aiden reads your upcoming events on your device. We store the email address of the connected calendar and the number of events found, not the events themselves.</li>
          <li><strong>Epic MyChart:</strong> When you import from MyChart, Aiden reads the patient's contact details, medications, allergies, conditions, insurance, doctors and upcoming appointments on your device, and saves only what you choose. We also save the patient's name, photo and MyChart patient ID to remember the connection. We don't keep your MyChart password. Disconnecting removes the imported appointments; anything else you imported stays until you delete it.</li>
          <li><strong>Apple Health or Health Connect (mobile app):</strong> Aiden reads health data on your device. We store only that it is connected, not the health data.</li>
        </ul>
        <p style={p}><strong>Technical data.</strong> Like most online services, our systems and hosting provider record technical information when you use Aiden, such as your IP address, browser or device type, and errors. We use it to run Aiden, fix problems, and keep it secure. We do not use analytics or advertising trackers.</p>
        <p style={p}><strong>Notifications and communication preferences.</strong> If you opt in to email or SMS reminders, we collect the contact details necessary to send them.</p>

        <h2 style={h2}>2. How We Use Your Information</h2>
        <p style={p}>We use the information we collect to:</p>
        <ul style={ul}>
          <li>Provide, maintain, and improve the Aiden platform</li>
          <li>Personalise your experience and surface relevant information about your care recipients</li>
          <li>Send appointment reminders and notifications you have requested</li>
          <li>Help identify local help, transportation, and other services that may suit your care recipient</li>
          <li>Power Aiden's AI features, described in section 6</li>
          <li>Respond to your support requests and communicate with you about your account</li>
          <li>Detect and prevent fraud, abuse, and security incidents</li>
          <li>Comply with applicable legal obligations</li>
        </ul>
        <p style={p}>We do not use your or your care recipient's health or personal information to serve you advertisements.</p>

        <h2 style={h2}>3. How We Store and Protect Your Data</h2>
        <p style={p}>
          Your information is stored with <strong>Firebase</strong> (Google Cloud Platform). Google encrypts it while it is stored and while it travels between your device and its servers. Google reports that Firebase meets the SOC 2 and ISO 27001 security standards. Those reviews cover Google's systems, not Aiden itself.
        </p>
        <p style={p}>
          Other Aiden users cannot see your records unless you share them or work in the same organization (see section 4). A small number of people who run Aiden can access stored information when needed to fix a problem, answer your request, or keep the service secure.
        </p>
        <p style={p}>
          While we take data security seriously, no system can guarantee absolute security. We encourage you to use a strong, unique password and to keep your login credentials private.
        </p>

        <h2 style={h2}>4. Information Sharing and Disclosure</h2>
        <p style={p}><strong>We do not sell your personal information.</strong> We do not rent, trade, or share your personal or health information with third parties for marketing or advertising purposes.</p>
        <p style={p}>We may share your information only in the following limited circumstances:</p>
        <ul style={ul}>
          <li><strong>Service providers:</strong> We share information with companies that help us run Aiden, as needed for the services they provide:
            <ul style={{ paddingLeft: 20, listStyle: 'circle' }}>
              <li><strong>Google (Firebase and Google Cloud):</strong> account sign-in, data storage, and hosting. The fonts on our pages also come from Google.</li>
              <li><strong>Anthropic:</strong> the AI service behind the features described in section 6.</li>
              <li><strong>Google Maps:</strong> address suggestions. The text you type into an address search is sent to Google and, if you allow location access, so is your approximate area.</li>
              <li><strong>U.S. National Library of Medicine:</strong> medication name suggestions. Only the medication name you type is sent.</li>
              <li><strong>Resend and Twilio:</strong> delivery of emails and text messages. Our reminder messages do not include health details.</li>
              <li><strong>Formspree:</strong> messages you send through our website contact form.</li>
            </ul>
          </li>
          <li><strong>When you share:</strong> You can create links for other people. Anyone who has a link can open it.
            <ul style={{ paddingLeft: 20, listStyle: 'circle' }}>
              <li><strong>Helper requests:</strong> your helper sees what you need, who it is for, when, and your note. They see addresses only if you choose to share them.</li>
              <li><strong>Medication lists:</strong> a shared list shows the care recipient's name and medications. The link stops working after 30 days.</li>
            </ul>
          </li>
          <li><strong>Business accounts:</strong> If you use Aiden as part of an organization, such as a care facility, the records you create there belong to that organization.
            <ul style={{ paddingLeft: 20, listStyle: 'circle' }}>
              <li><strong>Your team:</strong> people on your team can see shared records, such as resident profiles, documents, and insurance information, including card photos and member IDs. Records may show the name of the person who added them.</li>
              <li><strong>The organization's owner:</strong> the owner can also see your work to-do list and read your work conversations with Ask Aiden. Staff and administrators cannot delete their work conversations.</li>
              <li><strong>If you leave:</strong> you lose access to the organization's records, and what you added stays with the organization.</li>
              <li><strong>Your personal records:</strong> records in a personal Aiden account are kept separate. Your organization's owner cannot see them.</li>
            </ul>
          </li>
          <li><strong>Legal requirements:</strong> We may disclose your information if required to do so by law, court order, or governmental authority, or to protect the rights, property, or safety of Aiden, our users, or the public.</li>
          <li><strong>Business transfers:</strong> If Aiden is acquired by or merges with another company, your information may be transferred as part of that transaction. We will notify you in advance of any such change in ownership.</li>
          <li><strong>With your consent:</strong> We may share your information for any other purpose with your explicit consent.</li>
        </ul>

        <h2 style={h2}>5. Health Information and HIPAA</h2>
        <p style={p}>
          Aiden is a personal caregiving organisation tool, not a healthcare provider or health plan. As such, we are not a "covered entity" under the Health Insurance Portability and Accountability Act (HIPAA). The health information you enter about your care recipients is stored as general user data, not as regulated Protected Health Information (PHI) under HIPAA.
        </p>
        <p style={p}>
          You are responsible for determining whether using Aiden is appropriate given your own legal obligations. If you are a licensed healthcare professional using Aiden in a professional capacity, please contact us before doing so.
        </p>

        <h2 style={h2}>6. AI Features</h2>
        <p style={p}>
          Some parts of Aiden use artificial intelligence provided by Anthropic, an outside company. They stay off until you agree to use them. When you use one, we send Anthropic the information it needs to respond:
        </p>
        <ul style={ul}>
          <li><strong>Ask Aiden:</strong> your first name, your messages, and details about the people you care for. These details are their first name or nickname, relationship to you, age, state, conditions, allergies, medications, insurance plans, the names and specialties of their care team, upcoming appointments, tasks, care changes, notes, and the names of uploaded documents. If you saved an insurance card, they also include the plan, costs, the plan's phone numbers, and other details from the card, but not the card photos or the member ID, group, and pharmacy number fields. In a business account, we send only your first name and your messages.</li>
          <li><strong>Care guidance:</strong> your care recipient's first name or nickname, relationship to you, age, state, care setting, conditions, allergies, medications, mobility needs, insurance plans and card details (as described for Ask Aiden), care team, upcoming appointments, and notes.</li>
          <li><strong>Family digest:</strong> your first name and your care recipient's first name, conditions, medications, appointments, care changes, and any personal note you add.</li>
          <li><strong>Insurance card reading:</strong> the photos you choose to have read, and everything visible in them, such as the member's name and member ID. If you type in the details instead, no photos are sent.</li>
          <li><strong>Medication list import:</strong> the PDF or photo you upload, and the medications already saved for that person.</li>
          <li><strong>Insurance appeal letters:</strong> your name and your care recipient's full name, date of birth, conditions, medications, insurance plan, member ID, group number, and the claim and denial details you enter. Insurance plans usually need these to find the claim. You can remove the plan, member ID, and group number before creating the letter.</li>
        </ul>
        <p style={p}>
          For Ask Aiden, care guidance, and the family digest, we do not send the full name, date of birth, email, phone number, street address, or city saved in your care recipient's profile. Anything you type yourself, such as messages, notes, and file names, may be sent as you wrote it, so leave out details you do not want to share.
        </p>
        <p style={p}>
          Under Anthropic's commercial terms, it may not use this information to train its AI models. Anthropic may keep it for a limited time under its own data retention practices. We do not sell it. If you prefer not to share information with an AI service, you can use the rest of Aiden without these features.
        </p>
        <p style={p}>
          Your conversations with Ask Aiden are stored in your account until you delete them or your account. In a business account, they are stored with your organization, and its owner can read them (see section 4).
        </p>
        <p style={p}>
          Aiden's AI features provide general information. They are not a medical professional, can make mistakes, and do not give medical, legal, or financial advice. Always consult qualified professionals about decisions that affect your care recipient's health or safety.
        </p>

        <h2 style={h2}>7. Data Retention</h2>
        <p style={p}>
          We keep your information for as long as your account is active. When you delete your account, we delete your profile, care recipient information, appointments, files, and personal conversations from our live systems right away. Copies may remain in our providers' backups and logs for a limited time.
        </p>
        <p style={p}>
          If you use a business account, records you created for your organization, including work to-dos and work conversations with Ask Aiden, stay with the organization after you leave it or delete your account. To ask about those records, contact your organization.
        </p>
        <p style={p}>
          We may retain certain data for longer periods where required by law or to resolve disputes.
        </p>

        <h2 style={h2}>8. Your Rights and Choices</h2>
        <p style={p}>You have the following rights with respect to your personal information:</p>
        <ul style={ul}>
          <li><strong>Access:</strong> You may request a copy of the personal information we hold about you.</li>
          <li><strong>Correction:</strong> You may update or correct inaccurate information through your account settings.</li>
          <li><strong>Deletion:</strong> You may delete your account and all associated data at any time through the Account page. Deletion cannot be undone. It does not include records that belong to an organization you work with (see section 7).</li>
          <li><strong>AI features:</strong> You can turn AI features on or off at any time in your account settings.</li>
          <li><strong>Insurance cards:</strong> You can remove a saved insurance card at any time. This deletes its photos and details from the care recipient's profile, but not details you used elsewhere, such as in a conversation or a claim.</li>
          <li><strong>Data portability:</strong> You may request an export of your data in a readable format by contacting us at the email address below.</li>
          <li><strong>Opt-out of communications:</strong> You can turn email and text reminders off in your settings.</li>
        </ul>
        <p style={p}>
          If you are located in the European Economic Area (EEA) or California, you may have additional rights under the GDPR or CCPA respectively. Please contact us to exercise those rights.
        </p>

        <h2 style={h2}>9. Cookies and Tracking</h2>
        <p style={p}>
          Aiden stores small amounts of information in your browser or on your device to keep you signed in, remember your display choices, and keep accounts you connect working. We do not use analytics, advertising, or tracking cookies.
        </p>
        <p style={p}>
          You can clear or block this storage in your browser settings, but you may be signed out and some features may stop working.
        </p>

        <h2 style={h2}>10. Children's Privacy</h2>
        <p style={p}>
          Aiden is not intended for use by anyone under the age of 13. We do not knowingly collect personal information from children under 13. If you believe a child has provided us with their personal information, please contact us and we will promptly delete it.
        </p>

        <h2 style={h2}>11. Changes to This Policy</h2>
        <p style={p}>
          We may update this Privacy Policy from time to time. When we make material changes, we will notify you via email or a prominent in-app notice at least 14 days before the changes take effect. Your continued use of Aiden after the effective date constitutes acceptance of the updated policy.
        </p>

        <h2 style={h2}>12. Contact Us</h2>
        <p style={p}>
          If you have questions, concerns, or requests regarding this Privacy Policy or our data practices, please contact us:
        </p>
        <p style={{ ...p, background: C.bgWarm, borderRadius: 14, padding: '20px 24px', border: `1px solid ${C.border}` }}>
          <strong>Aiden Caregiving, LLC</strong><br />
          Email: <a href="mailto:support@aidencare.co" style={{ color: C.roseDark }}>support@aidencare.co</a><br />
          Website: aidencare.co
        </p>

      </div>

      <Footer />
    </div>
  );
}
