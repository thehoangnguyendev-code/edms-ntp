"""
Takes the sample pictures of dashboard cards shown in the Widget Library (eqms/public/dashboard-previews/<card id>.webp).

Run it ONLY against a throwaway clone of DEV (see README.md): it adds cards to the signed-in person's dashboard and saves that layout.
Every person's name in the card is replaced by a sample name and every e-mail address is masked before the picture is taken,
so a picture shipped with the app never shows a real person.

  EQMS_PREVIEW_PASSWORD=...  python capture.py --names <file outside the repo> [--only id1,id2] [--base http://localhost:3112]

--names: one full name per line (the full_name column of app_users of the clone); required, kept outside the repository.
"""
import argparse
import os
import re
import sys
from io import BytesIO
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
DEFAULT_OUT = HERE.parent.parent / "public" / "dashboard-previews"
WIDTH = 720  # every picture is this wide; the library fits it into its frame


def parse():
    p = argparse.ArgumentParser(description="Take the Widget Library sample pictures from a throwaway DEV clone.")
    p.add_argument("--base", default="http://localhost:3112", help="frontend of the clone (default %(default)s)")
    p.add_argument("--user", default="admin", help="account of the clone that may see the cards (default %(default)s)")
    p.add_argument("--names", required=True, help="file with the full names to hide, one a line (outside the repository)")
    p.add_argument("--only", default="", help="comma-separated card ids; default: every card on the dashboard")
    p.add_argument("--out", default=str(DEFAULT_OUT), help="folder of the pictures (default %(default)s)")
    return p.parse_args()


def dismiss(page):
    for label in ["Continue Working", "Tiếp tục làm việc"]:
        button = page.get_by_role("button", name=label)
        if button.count():
            button.first.click()
            page.wait_for_timeout(800)


def main():
    args = parse()
    password = os.environ.get("EQMS_PREVIEW_PASSWORD")
    if not password:
        sys.exit("Set EQMS_PREVIEW_PASSWORD to the clone's throwaway password.")
    names = sorted({line.strip() for line in open(args.names, encoding="utf-8") if line.strip()}, key=len, reverse=True)
    if not names:
        sys.exit("The names file is empty: without it real names could appear in the pictures.")
    privacy = (HERE / "privacy.js").read_text(encoding="utf-8")
    only = [card for card in args.only.split(",") if card]
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
        page.goto(args.base + "/login", wait_until="domcontentloaded"); page.wait_for_timeout(5000)
        page.get_by_placeholder("Enter your email or username").fill(args.user)
        page.get_by_placeholder("Enter your password").fill(password)
        page.get_by_role("button", name="Sign In").click(); page.wait_for_timeout(8000); dismiss(page)
        page.goto(args.base + "/dashboard", wait_until="domcontentloaded"); page.wait_for_timeout(8000); dismiss(page)
        page.get_by_text("Tiếng Việt", exact=True).first.click(); page.wait_for_timeout(3000)  # the pictures are in Vietnamese
        page.add_style_tag(content=".fixed.bottom-20.right-6 { display: none !important; }")  # the scroll-to-top button

        shown = page.eval_on_selector_all("[data-dashboard-widget]", "els => els.map(e => e.dataset.dashboardWidget)")
        missing = [card for card in only if card not in shown]
        if missing:  # put the cards that are only in the library on the dashboard, then save (on the clone)
            page.get_by_role("button", name=re.compile("^(Thêm tiện ích|Add Widgets)$")).first.click(); page.wait_for_timeout(1500)
            for card in missing:
                item = page.locator(f'[data-widget-library-item="{card}"]')
                if not item.count():
                    sys.exit(f"{card}: not in the Widget Library of {args.user}.")
                item.scroll_into_view_if_needed(); page.wait_for_timeout(500)
                item.get_by_role("button").last.click(); page.wait_for_timeout(300)
            page.keyboard.press("Escape"); page.wait_for_timeout(1000)
            page.get_by_role("button", name=re.compile("^(Lưu bố cục|Save Layout)$")).first.click(); page.wait_for_timeout(3000)

        cards = only or page.eval_on_selector_all("[data-dashboard-widget]", "els => els.map(e => e.dataset.dashboardWidget)")
        masked = 0
        for card in cards:
            body = page.locator(f'[data-dashboard-widget="{card}"] [data-dashboard-widget-body]')
            body.scroll_into_view_if_needed(); page.wait_for_timeout(1800)  # let the data load and the entrance finish
            page.mouse.move(5, 5)
            masked += page.evaluate(privacy, [body.element_handle(), names])
            picture = Image.open(BytesIO(body.screenshot(animations="disabled")))
            picture = picture.resize((WIDTH, round(picture.height * WIDTH / picture.width)), Image.LANCZOS)
            picture.save(out / f"{card}.webp", "WEBP", quality=82, method=6)
            print(f"{card}.webp {picture.size[0]}x{picture.size[1]}")
        print(f"text pieces with a name or e-mail replaced: {masked}. Look at every picture before committing it.")
        browser.close()


if __name__ == "__main__":
    main()
