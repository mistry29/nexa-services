# London Spark Clean – launch-ready MVP

This is a practical MVP for launching a cleaning marketplace website this week.

## What is included
- branded customer-facing booking website
- instant quote calculator
- service area selection
- booking form with timeslots
- cleaner application flow
- admin approval workflow for cleaner accounts
- cleaner/admin login portal
- cleaner ability to accept and complete jobs
- admin stats dashboard
- SQLite database for local launch/demo use

## Demo logins
- Admin: `admin@londonsparkclean.co.uk` / `Admin123!`
- Cleaner: `cleaner@londonsparkclean.co.uk` / `Cleaner123!`

## Run locally
```bash
npm install
npm start
```
Then open:
```bash
http://localhost:3000
```

## Recommended go-live stack this week
- Deploy app on Render, Railway or a small VPS
- Move SQLite to Supabase Postgres for production
- Add your domain, for example `londonsparkclean.co.uk`
- Set `JWT_SECRET` in production
- Add Stripe payment links or checkout
- Add Resend / Mailgun / Twilio for confirmations
- Add privacy policy, cookies policy, T&Cs and cancellation policy pages

## Suggested launch positioning
- East & Central London only for the first 30 days
- Focus on Airbnb turnovers, standard cleans and deep cleans
- Onboard 10–15 cleaners, approve only the best 4–6 first
- Push Google Ads around “cleaner near me”, “Airbnb cleaner London”, “deep clean East London”

## Important note
This is an MVP. It is strong enough to demo, test demand and soft-launch. For full production resilience you should still add:
- payment processing
- automated notifications
- document upload / vetting
- role-based auditing
- production hosting and backups
