import Link from "next/link";
import { LegalPage, h2 } from "@/components/legal-page";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ title: "Terms of use", description: "The rules for ordering, room requests and banquet enquiries at Birch.", path: "/terms" });

// Plain-language draft. Have a lawyer review before launch.
export default function TermsPage() {
  return (
    <LegalPage eyebrow="The small print" title="Terms of use">
      {({ legal, contact, rooms, tax }) => (
        <>
          <p className="text-sm text-muted">These terms apply to this website and to ordering, room requests and banquet enquiries made through it. The business is {legal.entity} (GSTIN {legal.gst_number}), {contact.address}.</p>

          <h2 className={h2}>Ordering food</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>An order you send is a request. It is accepted when our staff confirm it. Table orders are confirmed by the waiter; takeaway and delivery orders may be confirmed by a phone call to the number you gave.</li>
            <li>Prices are in rupees; GST at {tax?.gst_percent ?? 5}% is added where applicable. The price on the bill is the price you pay.</li>
            <li>Payment is made at the restaurant or to the delivery rider (cash or UPI). We do not take payment on this website.</li>
            <li>Dishes can sell out or be unavailable at certain hours; we will tell you if something you ordered cannot be made. Photos are for illustration.</li>
            <li>Please tell the staff about allergies before you order. Our kitchen handles nuts, dairy, gluten and other allergens.</li>
            <li>Delivery is available only inside our delivery distance, with a fee shown before you order. Delivery times are estimates.</li>
          </ul>

          <h2 className={h2}>Rooms</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>The rooms page shows ₹{rooms?.price ?? 2500} per room per night plus GST at {rooms?.gst_percent ?? 5}%. A first-time guest gets {rooms?.first_stay_discount_percent ?? 10}% off. Offers can change.</li>
            <li>A room request is not a confirmed booking. Your booking is confirmed only when we call or message you to say so. Unconfirmed requests expire after a short time.</li>
            <li>Guests must show a valid photo ID at check-in, as the law requires. Payment is at the hotel.</li>
            <li>Cancellation is explained on our <Link className="text-brand underline" href="/refund">cancellation page</Link>.</li>
          </ul>

          <h2 className={h2}>Banquet hall</h2>
          <p>An enquiry is not a booking. We will call you to discuss the date, menu and price; a booking is confirmed only in writing from us.</p>

          <h2 className={h2}>Fair use</h2>
          <p>Please give correct details and do not place fake or prank orders or requests. We may refuse orders, ask you to sign in with Google, or block abuse. Do not try to break or overload the website.</p>

          <h2 className={h2}>Our responsibility</h2>
          <p>We take care to keep the website accurate and available, but it is provided as it is and may sometimes be down. Nothing here limits your rights under Indian consumer law.</p>

          <h2 className={h2}>Law and contact</h2>
          <p>These terms are governed by the laws of India and the courts at Patna. Questions: <a className="inline-block py-2 text-brand" href={`mailto:${contact.email}`}>{contact.email}</a>, {contact.phone}. See also our <Link className="text-brand underline" href="/privacy">privacy policy</Link>.</p>
        </>
      )}
    </LegalPage>
  );
}
