# Widget Library sample pictures

The Widget Library shows one sample picture per dashboard card, `eqms/public/dashboard-previews/<card id>.webp`
(720 px wide, Vietnamese). The library reads no data. When a card's design changes, take its picture again.

**Run only against a throwaway clone of the DEV database.** The script adds cards to the signed-in person's dashboard and
saves that layout. Never run it against TEST or PROD.

## Steps

1. Clone the DEV database into a scratch database. Give the clone's `admin` a throwaway password (pgcrypto `crypt`).
   Point the clone's SMTP host at an invalid name so it sends no e-mail.
2. Start a backend on that database (for example on port 5100), and Vite on port 3112 pointed at it.
3. Write the full names of the clone's people to a file **outside the repository**:
   `select full_name from app_users where full_name is not null`.
4. Run:

   ```bash
   pip install playwright pillow   # needs Microsoft Edge installed
   EQMS_PREVIEW_PASSWORD=<throwaway password> python eqms/scripts/dashboard-previews/capture.py \
     --names <names file> --only audit-recent-events,compliance-queues
   ```

   Without `--only`, every card on the dashboard is taken.
5. Look at every new picture. It must not show a real name or e-mail address.
6. Delete the names file, the clone database and its password.

`privacy.js` replaces each listed name with a sample name and masks e-mail addresses in the card before the picture is
taken.
