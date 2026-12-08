# syntax=docker/dockerfile:1.7
# OnlyOffice Document Server with exactly one plugin, draw.io, and without the Plugin Manager.
#
# The plugins are installed here, once, when the image is built, and not by the Document Server each time it starts: a start then needs no Internet and always
# yields the same plugin files (PLUGINS_ENABLED=false in docker-compose.yml turns the start-up installation off). The Plugin Manager (the "marketplace" folder) is
# removed so that a person editing a document cannot install a plugin of their own from the marketplace. Which sessions may use draw.io is decided by the backend
# (OnlyOfficeDocumentEditService: the Plugins tab is offered only to a person in Edit mode).
ARG ONLYOFFICE_VERSION=9.4.0.1
FROM onlyoffice/documentserver:${ONLYOFFICE_VERSION}

ARG DRAWIO_PLUGIN=drawio
# The draw.io page of version 8.2 loads its scripts and style from onlyoffice.github.io; the same files are in /sdkjs-plugins/v1 of this server, so the page is
# pointed at those (the build fails if an outside address is left), and a pre-compressed copy that nginx would serve instead is removed.
RUN PLUGINS=/var/www/onlyoffice/documentserver/sdkjs-plugins \
    && documentserver-pluginsmanager.sh -r false --install=${DRAWIO_PLUGIN} \
    && rm -rf "$PLUGINS/marketplace" \
    && DRAWIO_PAGE=$(ls -d "$PLUGINS"/\{*\}/index.html) \
    && test "$(echo "$DRAWIO_PAGE" | wc -l)" = 1 \
    && sed -i 's#https://onlyoffice.github.io/sdkjs-plugins/v1/#../v1/#g' "$DRAWIO_PAGE" \
    && rm -f "$DRAWIO_PAGE.gz" \
    && ! grep -q 'onlyoffice.github.io' "$DRAWIO_PAGE" \
    && chown -R ds:ds "$PLUGINS"

# EQMS side-by-side comparison: a script that reports and moves the vertical scroll position of the editor when the EQMS page asks (see eqms-scroll-bridge.js). It uses
# internal names of this version: the build fails if the editor page cannot be patched. nginx serves this page with gzip_static off, so its pre-compressed copy is not used.
COPY eqms-scroll-bridge.js /var/www/onlyoffice/documentserver/web-apps/apps/documenteditor/main/eqms-scroll-bridge.js
RUN PAGE=/var/www/onlyoffice/documentserver/web-apps/apps/documenteditor/main/index.html \
    && sed -i 's#</body>#<script src="eqms-scroll-bridge.js?v=1"></script></body>#' "$PAGE" \
    && grep -q 'eqms-scroll-bridge.js' "$PAGE" \
    && chown ds:ds "$(dirname "$PAGE")/eqms-scroll-bridge.js" "$PAGE"

# EQMS signature boxes: a script that types one signature box at the cursor when the EQMS page asks (see eqms-insert-bridge.js). The connector of the Document Server is not in
# this edition. The build fails if the editor page cannot be patched.
COPY eqms-insert-bridge.js /var/www/onlyoffice/documentserver/web-apps/apps/documenteditor/main/eqms-insert-bridge.js
RUN PAGE=/var/www/onlyoffice/documentserver/web-apps/apps/documenteditor/main/index.html \
    && sed -i 's#</body>#<script src="eqms-insert-bridge.js?v=1"></script></body>#' "$PAGE" \
    && grep -q 'eqms-insert-bridge.js' "$PAGE" \
    && rm -f "$PAGE.gz" \
    && chown ds:ds "$(dirname "$PAGE")/eqms-insert-bridge.js" "$PAGE"

# EQMS idle lock: every editor page tells the page that embeds it that the person is working (see eqms-activity-bridge.js). The build fails if an editor page cannot be
# patched or if there is none.
COPY eqms-activity-bridge.js /var/www/onlyoffice/documentserver/web-apps/apps/eqms-activity-bridge.js
RUN APPS=/var/www/onlyoffice/documentserver/web-apps/apps \
    && PAGES=$(ls "$APPS"/*editor/*/index.html) \
    && test -n "$PAGES" \
    && for PAGE in $PAGES; do \
         sed -i 's#</body>#<script src="../../eqms-activity-bridge.js?v=1"></script></body>#' "$PAGE" \
         && grep -q 'eqms-activity-bridge.js' "$PAGE" \
         && rm -f "$PAGE.gz" \
         && chown ds:ds "$PAGE" || exit 1; \
       done \
    && chown ds:ds "$APPS/eqms-activity-bridge.js"
