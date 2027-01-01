// What to say at each step of a hold request (Requested → Waiting for the pharmacist →
// Held / Not available), with what to do next. Used by this pharmacy's chat.

export const HOLD_ID_RE = /\bh_[A-Za-z0-9_-]{22}\b/;

const time = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' });

export function holdStatusText(state, profile) {
  const where = profile?.name || 'the pharmacy';
  const what = `${state.item} × ${state.quantity}`;
  switch (state.phase) {
    case 'sending': return `Sending your request for ${what}. Check the details when this site asks you to confirm.`;
    case 'waiting': return `Sent. Waiting for the pharmacist at ${where} to say Yes or No. ${what}, pick up by ${time(state.pick_up_by)}. You can keep this page open.`;
    case 'held': return `Held for you until ${time(state.held_until)}. ${what} at ${where}${profile?.address ? `, ${profile.address}` : ''}. Bring your prescription if you have one. You pay at the pharmacy.`;
    case 'declined': return `Not available: ${where} could not hold ${state.item} today. Try other pharmacies on MedicineLink.`;
    case 'expired': return 'This request has expired. Requests are deleted after 24 hours.';
    default: return state.reason || 'Nothing was sent.';
  }
}
