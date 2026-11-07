import { LegalPage, h2 } from "@/components/legal-page";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ title: "Privacy policy", description: "What Birch keeps about you, why, for how long, and how to delete it.", path: "/privacy" });

// Written from what the system actually does, in line with India's Digital Personal Data Protection Act, 2023. Have a lawyer review before launch.
export default function PrivacyPage() {
  return (
    <LegalPage eyebrow="Your data" title="Privacy policy">
      {({ legal, contact }) => (
        <>
          <p className="text-sm text-muted">Birch (Rooms, Restaurant &amp; Banquet), Amhara, Patna, is run by {legal.entity}. This explains what we keep when you use this website, order from your table, or ask for a room or the banquet hall.</p>

          <h2 className={h2}>What we keep</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Orders: what you ordered, the table, the time and the amount. For takeaway and delivery also your name and mobile number, and for delivery your address and location.</li>
            <li>Room requests and banquet enquiries: your name, mobile number, dates, number of guests and any note you write.</li>
            <li>If you sign in: your mobile number or email, name, favourites and order history. If you use Google, we receive your name and email from Google; we never see your Google password.</li>
            <li>Basic technical data your browser sends, such as device type and IP address, used to keep the site working and to block abuse.</li>
          </ul>

          <h2 className={h2}>Why we use it</h2>
          <p>To make and serve your order, confirm it with you by phone, deliver it, handle a room or banquet request, show your history and favourites, issue bills, keep the restaurant&apos;s accounts as the law requires, and stop fake or prank orders. We send offers or news only if you tick the box to say yes, and you can turn that off in your account at any time.</p>

          <h2 className={h2}>How long we keep it</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Name and phone on an order are removed after 12 months. The order lines and amounts stay for 24 months, then they are deleted; totals per day are kept for accounts and tax.</li>
            <li>Room and banquet requests are kept for the same period.</li>
            <li>Your account stays until you delete it.</li>
          </ul>

          <h2 className={h2}>Who helps us</h2>
          <p>We use Supabase (database and sign-in), Vercel (hosting), Cloudinary (photos) and Google (only if you choose Sign in with Google). If you tap a WhatsApp button, WhatsApp&apos;s own terms apply to that chat. They handle data only to provide those services to us, and some of their servers are outside India. We never sell your data and we never ask for card, bank or PAN details on this site; payment is made at the restaurant.</p>

          <h2 className={h2}>Your rights</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Ask what we hold about you, and have it corrected or erased.</li>
            <li>Change your name or marketing choice any time in your account.</li>
            <li>Delete your account and personal data yourself from your account page. Past orders stay in the restaurant&apos;s records for accounting, with your name and number removed.</li>
            <li>Withdraw consent to offers at any time. Children under 18 should ask a parent before sharing details with us.</li>
          </ul>

          <h2 className={h2}>Grievance officer</h2>
          <p>For any complaint about your data, write to the Grievance Officer, {legal.entity}, {contact.address}, email <a className="inline-block py-2 text-brand" href={`mailto:${contact.email}`}>{contact.email}</a> or call {contact.phone}. We reply within 7 days. If you are not satisfied you may complain to the Data Protection Board of India.</p>

          <h2 className={h2}>Keeping it safe</h2>
          <p>Orders are priced on our server, access to staff screens needs a sign-in, and the database only lets each person see their own data. If this policy changes, the new version will be posted here.</p>
        </>
      )}
    </LegalPage>
  );
}
