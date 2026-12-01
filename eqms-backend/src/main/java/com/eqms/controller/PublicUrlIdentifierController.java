package com.eqms.controller;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Address translation, never authorization. No domain fields or tokens are returned.
 * The browser needs this before sign-in, including token-protected copy links.
 * Every subsequent domain API retains its original authentication/object checks. */
@RestController
@RequestMapping("/public-identifiers")
public class PublicUrlIdentifierController {
    private static final String UUID_PATTERN = "(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
    private final JdbcTemplate jdbc;

    public PublicUrlIdentifierController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record LookupRequest(@NotNull @Size(max = 64) List<@NotNull @Pattern(regexp = "(?:[0-9A-Za-z]{12}|" + UUID_PATTERN + ")") String> identifiers) { }
    public record Identifier(UUID uuid, String publicId) { }

    @PostMapping("/resolve")
    @Transactional(readOnly = true)
    public ResponseEntity<List<Identifier>> resolve(@Valid @RequestBody LookupRequest request) {
        var ids = request.identifiers().stream().distinct().toList();
        if (ids.isEmpty()) return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(List.of());
        var uuids = new ArrayList<String>();
        var codes = new ArrayList<String>();
        for (var id : ids) {
            if (id.length() == 36) uuids.add(UUID.fromString(id).toString());
            else codes.add(id);
        }
        // A bounded, indexed read only. Unknown values allocate nothing and
        // disclose no existence/state/permission information about domain rows.
        var result = new ArrayList<Identifier>();
        if (!uuids.isEmpty()) result.addAll(jdbc.query(
            "SELECT record_id, public_id FROM public_url_identifiers WHERE record_id IN (" + String.join(",", java.util.Collections.nCopies(uuids.size(), "?::uuid")) + ")",
            (rs, row) -> new Identifier(rs.getObject("record_id", UUID.class), rs.getString("public_id")), uuids.toArray()));
        if (!codes.isEmpty()) result.addAll(jdbc.query(
            "SELECT record_id, public_id FROM public_url_identifiers WHERE public_id IN (" + String.join(",", java.util.Collections.nCopies(codes.size(), "?")) + ")",
            (rs, row) -> new Identifier(rs.getObject("record_id", UUID.class), rs.getString("public_id")), codes.toArray()));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }
}
