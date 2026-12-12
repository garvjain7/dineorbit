import type { CSSProperties } from 'react'

type ReceiptItem = { name: string; quantity: number; unitPrice: string; total: string }
type AmountLine = { label: string; value: string; strong?: boolean }
type GuestBillEmailProps = {
  restaurantName: string
  tableName: string
  orderNumber: string
  items: ReceiptItem[]
  amounts: AmountLine[]
  status: string
  stamp: string
  statusColor: string
  paymentMethod: string
  amountPaid: string
  balance?: string
}

const baseFont: CSSProperties = { fontFamily: 'Arial, Helvetica, sans-serif', color: '#27332f' }
const monoFont: CSSProperties = { fontFamily: 'Consolas, Menlo, monospace', letterSpacing: '.2px' }

export function GuestBillEmail(props: GuestBillEmailProps) {
  return <html>
    <head><meta name="viewport" content="width=device-width,initial-scale=1" /><meta charSet="utf-8" /><title>Your bill from {props.restaurantName}</title></head>
    <body style={{ margin: 0, padding: '24px 12px', backgroundColor: '#f5f3ed', ...baseFont }}>
      <table role="presentation" width="100%" cellSpacing={0} cellPadding={0}>
        <tbody><tr><td align="center">
          <table role="presentation" width="100%" cellSpacing={0} cellPadding={0} style={{ maxWidth: 560, backgroundColor: '#fff', border: '1px solid #e5e2da', borderRadius: 18, overflow: 'hidden' }}>
            <tbody>
              <tr><td style={{ padding: '25px 28px', backgroundColor: '#263b35', color: '#fff' }}>
                <p style={{ margin: '0 0 18px', color: '#f1a17f', fontSize: 12, fontWeight: 700, letterSpacing: 2 }}>DINEORBIT · BILL COPY</p>
                <h1 style={{ margin: '0 0 8px', fontSize: 25, lineHeight: 1.2 }}>Your meal, itemized.</h1>
                <p style={{ margin: 0, color: '#e6ebe7', fontSize: 14, lineHeight: 1.5 }}>A clear copy of your table bill from {props.restaurantName}.</p>
              </td></tr>
              <tr><td style={{ padding: '24px 20px' }}>
                <table role="presentation" width="100%" cellSpacing={0} cellPadding={0}><tbody><tr><td align="center">
                  <table role="presentation" width="100%" cellSpacing={0} cellPadding={0} style={{ maxWidth: 390, backgroundColor: '#fffdf7', border: '1px solid #e7e1d5', borderRadius: 5, boxShadow: '0 8px 22px rgba(39,51,47,.08)' }}>
                    <tbody><tr><td style={{ padding: '23px 21px 18px' }}>
                      <div style={{ paddingBottom: 15, textAlign: 'center', borderBottom: '1px dashed #cfc8bb' }}>
                        <p style={{ margin: '0 0 9px', color: '#263b35', fontFamily: 'Georgia, serif', fontSize: 23, fontWeight: 700 }}>{props.restaurantName}</p>
                        <p style={{ margin: 0, color: '#747a74', fontSize: 10, letterSpacing: 1.8, ...monoFont }}>TABLE {props.tableName} · ORDER #{props.orderNumber}</p>
                      </div>
                      <table role="presentation" width="100%" cellSpacing={0} cellPadding={0} style={{ marginTop: 8, borderCollapse: 'collapse' }}>
                        <tbody>{props.items.map((item, index) => <tr key={`${item.name}-${index}`}>
                          <td style={{ padding: '10px 4px 10px 0', borderBottom: '1px dashed #ddd7ca', color: '#27332f', fontSize: 12, fontWeight: 600, ...monoFont }}>{item.name}<br /><span style={{ color: '#747a74', fontSize: 10, fontWeight: 400 }}>{item.quantity} × {item.unitPrice}</span></td>
                          <td align="right" style={{ padding: '10px 0', borderBottom: '1px dashed #ddd7ca', color: '#27332f', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', ...monoFont }}>{item.total}</td>
                        </tr>)}</tbody>
                      </table>
                      <table role="presentation" width="100%" cellSpacing={0} cellPadding={0} style={{ marginTop: 11, borderTop: '1px dashed #cfc8bb', borderCollapse: 'collapse' }}>
                        <tbody>{props.amounts.map((amount, index) => <tr key={`${amount.label}-${index}`}>
                          <td style={{ padding: amount.strong ? '10px 0 2px' : '5px 0', color: amount.strong ? '#27332f' : '#68716b', fontSize: amount.strong ? 15 : 11, fontWeight: amount.strong ? 700 : 400, ...monoFont }}>{amount.label}</td>
                          <td align="right" style={{ padding: amount.strong ? '10px 0 2px' : '5px 0', color: '#27332f', fontSize: amount.strong ? 15 : 11, fontWeight: amount.strong ? 700 : 500, whiteSpace: 'nowrap', ...monoFont }}>{amount.value}</td>
                        </tr>)}</tbody>
                      </table>
                      <div style={{ marginTop: 14, textAlign: 'center' }}><span style={{ display: 'inline-block', padding: '5px 12px', border: `1px solid ${props.statusColor}`, borderRadius: 5, color: props.statusColor, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, transform: 'rotate(-4deg)' }}>{props.stamp}</span></div>
                      <p style={{ margin: '14px 0 0', color: '#68716b', fontSize: 11, lineHeight: 1.55, textAlign: 'center' }}>{props.status}<br />Payment method: {props.paymentMethod}<br />Paid so far: <strong>{props.amountPaid}</strong>{props.balance ? <><br />Balance remaining: <strong>{props.balance}</strong></> : null}</p>
                    </td></tr></tbody>
                  </table>
                  <div aria-hidden="true" style={{ maxWidth: 390, height: 9, overflow: 'hidden', color: '#fffdf7', fontSize: 14, letterSpacing: -2, lineHeight: '9px', whiteSpace: 'nowrap' }}>▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼▼</div>
                </td></tr></tbody></table>
                <p style={{ margin: '20px 8px 0', color: '#59635c', fontSize: 14, lineHeight: 1.6 }}>Demo receipt only. No real payment was processed. Keep this email as a copy of your bill.</p>
                <p style={{ margin: '10px 8px 0', color: '#858a84', fontSize: 12, lineHeight: 1.5 }}>A clear copy of your table bill from {props.restaurantName} is shown above. If you don’t see this email in your inbox, check your Spam folder.</p>
              </td></tr>
            </tbody>
          </table>
          <p style={{ margin: '16px 0 0', color: '#858a84', fontSize: 11 }}>Powered by DineOrbit</p>
        </td></tr></tbody>
      </table>
    </body>
  </html>
}
