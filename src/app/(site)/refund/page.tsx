import { LegalPage, h2 } from "@/components/legal-page";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ title: "Cancellation and refunds", description: "How cancelling an order, a room or a banquet booking works at Birch.", path: "/refund" });

// Payment is always offline, so "refund" mostly means "you were not charged". The owner should confirm the room and banquet policy.
export default function RefundPage() {
  return (
    <LegalPage eyebrow="If plans change" title="Cancellation and refunds">
      {({ contact }) => (
        <>
          <p className="text-sm text-muted">You do not pay anything on this website. All payments are made at the restaurant or hotel, so there is nothing to refund online.</p>

          <h2 className={h2}>Food orders</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Tell the waiter or call us before the kitchen starts cooking and we will cancel it at no charge.</li>
            <li>Once cooking has started we may not be able to cancel; you pay for what was made.</li>
            <li>If an item is wrong, cold or not what you ordered, tell us right away and we will replace it or take it off the bill.</li>
            <li>Delivery: if you refuse a delivery that was cooked as ordered, we may ask you to pay for the food.</li>
          </ul>

          <h2 className={h2}>Room bookings</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>You can cancel a request or a confirmed booking at any time by calling us or sending a WhatsApp message. Nothing has been charged online.</li>
            <li>If you paid an advance at the hotel, it is returned in full when you cancel at least 48 hours before check-in. Later cancellations or no-shows may keep one night&apos;s charge. The confirmation you receive is what applies.</li>
          </ul>

          <h2 className={h2}>Banquet</h2>
          <p>Any advance and cancellation terms are agreed in writing when the booking is confirmed.</p>

          <h2 className={h2}>Contact</h2>
          <p>Call {contact.phone} or email <a className="inline-block py-2 text-brand" href={`mailto:${contact.email}`}>{contact.email}</a>.</p>
        </>
      )}
    </LegalPage>
  );
}
