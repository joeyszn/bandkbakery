// Order confirmation emails. Only called from the server after an order's payment has been
// verified with PayPal, so it can't be used to send arbitrary mail from the bakery's address.
const BAKERY_EMAIL = process.env.BAKERY_EMAIL || 'bronxkaren1@gmail.com';
const BAKERY_NAME = 'The B&KERY';

export function escapeHtml(value){
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const money = n => `$${Number(n || 0).toFixed(2)}`;

// The basket sends the full "street, city, state zip" as `address`, so only add parts it doesn't already contain.
function deliveryAddress(order){
  const street = String(order.address || '');
  const extra = [order.city, order.state, order.zip].filter(p => p && !street.includes(String(p)));
  return [street, ...extra].filter(Boolean).join(', ');
}

function itemsRows(items){
  return items.map(item => `
    <tr style="border-bottom: 1px solid #e8e8e8;">
      <td style="padding: 12px; color: #522f1c; font-weight: 500;">${escapeHtml(item.name)}</td>
      <td style="padding: 12px; text-align: center; color: #522f1c;">× ${Number(item.quantity) || 1}</td>
      <td style="padding: 12px; text-align: right; color: #522f1c;">${money(item.price * item.quantity)}</td>
    </tr>`).join('');
}

function customerEmailHTML(order){
  const isDelivery = order.method === 'Delivery';
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color: #522f1c; line-height: 1.6;">
  <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
    <div style="text-align: center; padding: 30px 0; border-bottom: 3px solid #f9c75f;">
      <p style="font-size: 28px; font-weight: 700; margin: 0;">${BAKERY_NAME}</p>
      <p style="font-size: 14px; color: #f9c75f; margin: 8px 0 0;">You can taste the love! 💛</p>
    </div>
    <h2 style="font-size: 18px;">Order Confirmed!</h2>
    <p>Dear ${escapeHtml(order.name)},</p>
    <p>Thank you for your order! Your payment has been received and we're excited to prepare your delicious treats.</p>
    <h2 style="font-size: 18px;">Order Details</h2>
    <table style="width: 100%; border-collapse: collapse; margin: 15px 0;">
      <thead><tr style="background: #fff5e1;"><th style="padding: 12px; text-align: left;">Item</th><th style="padding: 12px;">Qty</th><th style="padding: 12px; text-align: right;">Price</th></tr></thead>
      <tbody>${itemsRows(order.items)}</tbody>
    </table>
    <p>Subtotal: <strong>${money(order.subtotal)}</strong><br>
    ${isDelivery ? `Delivery Fee: <strong>${money(order.delivery_fee)}</strong><br>` : ''}
    Total: <strong>${money(order.total)}</strong></p>
    <h2 style="font-size: 18px;">${isDelivery ? 'Delivery' : 'Pickup'} Details</h2>
    ${isDelivery
      ? `<p><strong>Delivery Address:</strong> ${escapeHtml(deliveryAddress(order))}</p>`
      : `<p><strong>Pickup:</strong> Karen &amp; Bruce's bakery</p>`}
    <p><strong>Requested Date/Time:</strong> ${order.schedule ? escapeHtml(order.schedule) : 'N/A — not specified'}</p>
    <div style="background: rgba(249, 199, 95, 0.1); padding: 15px; border-radius: 10px; margin: 20px 0;">
      <strong>🎉 Preparation Note:</strong> Karen &amp; Bruce will begin preparing your treats right away! Preparation times may vary depending on availability and current orders. Please allow 3-4 hours.
    </div>
    <p><strong>Special Instructions:</strong> ${order.notes ? escapeHtml(order.notes) : 'N/A — not provided'}</p>
    <p><strong>Order Number:</strong> ${escapeHtml(order.order_id)}</p>
    <div style="border-top: 1px solid #e8e8e8; padding-top: 20px; text-align: center; font-size: 12px; color: #9a9a9a;">
      <p>&copy; ${new Date().getFullYear()} ${BAKERY_NAME}. All treats are handmade with love.</p>
      <p>Questions? Contact us at ${escapeHtml(BAKERY_EMAIL)}</p>
    </div>
  </div>
</body></html>`;
}

function bakeryEmailHTML(order){
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color: #522f1c; line-height: 1.6;">
  <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
    <h2>📦 New Order Received! (${escapeHtml(order.order_id)})</h2>
    <h3>Customer Information</h3>
    <p><strong>Name:</strong> ${escapeHtml(order.name)}<br>
       <strong>Email:</strong> ${escapeHtml(order.email)}<br>
       <strong>Phone:</strong> ${escapeHtml(order.phone)}</p>
    <h3>Order Details</h3>
    <table style="width: 100%; border-collapse: collapse; margin: 15px 0;">
      <thead><tr style="background: #fff5e1;"><th style="padding: 12px; text-align: left;">Item</th><th style="padding: 12px;">Qty</th><th style="padding: 12px; text-align: right;">Price</th></tr></thead>
      <tbody>${itemsRows(order.items)}</tbody>
    </table>
    <p><strong>Total paid:</strong> ${money(order.total)}<br>
       <strong>Method:</strong> ${escapeHtml(order.method)}<br>
       ${order.method === 'Delivery' ? `<strong>Delivery Address:</strong> ${escapeHtml(deliveryAddress(order))}<br>` : ''}
       <strong>Requested Date/Time:</strong> ${order.schedule ? escapeHtml(order.schedule) : 'N/A — not specified'}<br>
       <strong>Special Instructions:</strong> ${order.notes ? escapeHtml(order.notes) : 'N/A — not provided'}</p>
  </div>
</body></html>`;
}

// Sends through Brevo's transactional email API. BAKERY_EMAIL must be a verified sender in Brevo.
async function sendEmail(to, subject, html){
  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY,
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: JSON.stringify({
      sender: { email: BAKERY_EMAIL, name: BAKERY_NAME },
      to: [{ email: to }],
      subject,
      htmlContent: html
    })
  });
  if (!resp.ok) {
    // Brevo explains the problem (e.g. an unverified sender) in the response body; log only that message.
    let detail = '';
    try { detail = (await resp.json())?.message || ''; } catch (e) {}
    throw new Error(`Brevo error ${resp.status}${detail ? `: ${detail}` : ''}`);
  }
}

// What the customer is told when the admin moves their order to a new stage.
// Pending (the starting stage) and Completed (they already have their order) send nothing.
function statusMessage(status, order){
  const isDelivery = order.method === 'Delivery';
  switch (status) {
    case 'preparing':
      return {
        subject: `We're baking your order - ${BAKERY_NAME}`,
        heading: 'Your order is in the oven!',
        body: `Karen &amp; Bruce have started preparing your order. We'll email you again when it's ready.`
      };
    case 'ready':
      return isDelivery
        ? {
            subject: `Your order is ready - ${BAKERY_NAME}`,
            heading: 'Your order is ready!',
            body: `Your treats are packed and will be on their way to <strong>${escapeHtml(deliveryAddress(order))}</strong> soon.`
          }
        : {
            subject: `Your order is ready for pickup - ${BAKERY_NAME}`,
            heading: 'Your order is ready for pickup!',
            body: `Your treats are packed and waiting for you at Karen &amp; Bruce's bakery.`
          };
    case 'cancelled':
      return {
        subject: `Your order was cancelled - ${BAKERY_NAME}`,
        heading: 'Your order was cancelled',
        body: `Your order has been cancelled. If you paid for it, your refund will be sent through PayPal. If you didn't expect this, please reply to this email or contact us at ${escapeHtml(BAKERY_EMAIL)}.`
      };
    default:
      return null;
  }
}

export const STATUS_EMAIL_STAGES = ['preparing', 'ready', 'cancelled'];

function statusEmailHTML(order, msg){
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color: #522f1c; line-height: 1.6;">
  <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
    <div style="text-align: center; padding: 30px 0; border-bottom: 3px solid #f9c75f;">
      <p style="font-size: 28px; font-weight: 700; margin: 0;">${BAKERY_NAME}</p>
      <p style="font-size: 14px; color: #f9c75f; margin: 8px 0 0;">You can taste the love! 💛</p>
    </div>
    <h2 style="font-size: 18px;">${msg.heading}</h2>
    <p>Dear ${escapeHtml(order.name || 'customer')},</p>
    <p>${msg.body}</p>
    <table style="width: 100%; border-collapse: collapse; margin: 15px 0;">
      <thead><tr style="background: #fff5e1;"><th style="padding: 12px; text-align: left;">Item</th><th style="padding: 12px;">Qty</th><th style="padding: 12px; text-align: right;">Price</th></tr></thead>
      <tbody>${itemsRows(Array.isArray(order.items) ? order.items : [])}</tbody>
    </table>
    <p><strong>Order Number:</strong> ${escapeHtml(order.order_id)}</p>
    <div style="border-top: 1px solid #e8e8e8; padding-top: 20px; text-align: center; font-size: 12px; color: #9a9a9a;">
      <p>&copy; ${new Date().getFullYear()} ${BAKERY_NAME}. All treats are handmade with love.</p>
      <p>Questions? Contact us at ${escapeHtml(BAKERY_EMAIL)}</p>
    </div>
  </div>
</body></html>`;
}

// Emails the customer about their order's new stage. Returns true only if an email was sent.
// `order` is a Supabase row (snake_case). Errors are logged, never thrown.
export async function sendStatusEmail(order, status){
  const msg = statusMessage(status, order);
  if (!msg || !order?.email) return false;
  if (!process.env.BREVO_API_KEY) {
    console.log('Email service not configured; skipping status email.');
    return false;
  }
  try {
    await sendEmail(order.email, msg.subject, statusEmailHTML(order, msg));
    return true;
  } catch (e) {
    console.error('Status email failed:', e?.message || e);
    return false;
  }
}

// `order` is a row as stored in Supabase (snake_case). Errors are logged, never thrown.
export async function sendOrderEmails(order){
  if (!process.env.BREVO_API_KEY) {
    console.log('Email service not configured; skipping confirmation emails.');
    return;
  }
  try {
    // Customer and bakery get separate emails, so the customer never sees the internal copy.
    if (order.email) await sendEmail(order.email, `Order Confirmation - ${BAKERY_NAME}`, customerEmailHTML(order));
    await sendEmail(BAKERY_EMAIL, `New order ${order.order_id}`, bakeryEmailHTML(order));
  } catch (e) {
    console.error('Order email failed:', e?.message || e);
  }
}
