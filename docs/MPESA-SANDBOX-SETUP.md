# GMA M-Pesa STK Push — Sandbox setup

GMA uses two Supabase Edge Functions for the KSh 200 registration payment:

- `mpesa-stk-push`: requires a signed-in GMA member, creates a pending payment row and requests a sandbox STK Push.
- `mpesa-callback`: receives Safaricom's asynchronous result, records the Checkout Request ID and M-Pesa receipt, and marks the payment as paid or failed.

A paid M-Pesa transaction remains in GMA's separate **pending admin review** state. Safaricom confirmation does not automatically activate an advertiser account.

## Supabase Edge Function secrets

In Supabase Dashboard → Edge Functions → Secrets, add:

| Secret | Sandbox value |
| --- | --- |
| `MPESA_ENVIRONMENT` | `sandbox` |
| `MPESA_CONSUMER_KEY` | Consumer Key from the Daraja sandbox app |
| `MPESA_CONSUMER_SECRET` | Consumer Secret from the Daraja sandbox app |
| `MPESA_PASSKEY` | Sandbox Lipa na M-Pesa Online Passkey from Daraja test data |
| `MPESA_SHORTCODE` | `174379` |
| `MPESA_CALLBACK_TOKEN` | A private random string of at least 32 characters |

Do not add any of these values to `config.js`, frontend JavaScript, GitHub, or this repository. Supabase supplies its own `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS`, and `SUPABASE_SECRET_KEYS` values to Edge Functions.

The callback URL is assembled by the STK function as:

`https://dgyvsuofnbshzilrwjrs.supabase.co/functions/v1/mpesa-callback?token=<MPESA_CALLBACK_TOKEN>`

## Daraja sandbox setup

1. Sign in at https://developer.safaricom.co.ke/.
2. Create a sandbox application and enable **M-Pesa Express / Lipa na M-Pesa Online Sandbox**.
3. Copy its sandbox Consumer Key and Consumer Secret.
4. Copy the sandbox Passkey from Daraja's test credentials / simulator.
5. Add the values above as Supabase Edge Function secrets.
6. Sign in to GMA with a pending advertiser account.
7. Open Registration Payment, enter a Daraja-supported sandbox test phone number, and select **Send KSh 200 STK Push**.
8. Complete the sandbox simulation using Daraja's simulator/test-data workflow.
9. Confirm the payment row records `checkout_request_id`, `mpesa_status = paid`, and `mpesa_receipt_number`.
10. Confirm the advertiser still requires GMA admin approval.

Sandbox uses Safaricom's test shortcode `174379`; it does not charge your real Buy Goods Till. The live Till and Store identifiers are reserved for the separate Safaricom production go-live process.

## Safety notes

- Never ask a customer for their M-Pesa PIN.
- The frontend only calls the authenticated STK function; Daraja credentials remain in Supabase secrets.
- The callback is token-protected and updates only a payment with a matching Checkout Request ID.
- Never activate an account solely from a browser-side success message.
