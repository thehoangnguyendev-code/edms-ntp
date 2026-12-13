package com.eqms.config;

import com.eqms.auth.ActuatorAccessFilter;
import com.eqms.auth.AuthTokenFilter;
import com.eqms.auth.RateLimitFilter;
import com.eqms.auth.IdempotencyFilter;
import com.eqms.auth.MetricsScrapeToken;
import org.springframework.core.annotation.Order;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import jakarta.servlet.DispatcherType;
import org.springframework.http.HttpMethod;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.beans.factory.annotation.Value;

import java.util.List;

@Configuration
public class SecurityConfig {

    /**
     * The filter is deliberately registered only in Spring Security's chain.
     * Without this disabled servlet registration, Spring Boot would invoke it a
     * second time and consume two tokens per request.
     */
    @Bean
    FilterRegistrationBean<RateLimitFilter> rateLimitFilterRegistration(RateLimitFilter rateLimitFilter) {
        FilterRegistrationBean<RateLimitFilter> registration = new FilterRegistrationBean<>(rateLimitFilter);
        registration.setEnabled(false);
        return registration;
    }

    /** Registered only in Spring Security's chain, like the rate limit filter (otherwise it would also run as a plain servlet filter). */
    @Bean
    FilterRegistrationBean<ActuatorAccessFilter> actuatorAccessFilterRegistration(ActuatorAccessFilter actuatorAccessFilter) {
        FilterRegistrationBean<ActuatorAccessFilter> registration = new FilterRegistrationBean<>(actuatorAccessFilter);
        registration.setEnabled(false);
        return registration;
    }

    /**
     * The paths of the monitoring server: the figures it reads and the webhook its alerts come back on. It has no user session, so it has its own chain: the scrape token
     * and nothing else.
     * Every other actuator path stays in the chain below (signed in, with the System Information permission).
     */
    @Bean
    @Order(1)
    SecurityFilterChain metricsScrapeFilterChain(HttpSecurity http, @Value("${app.metrics.scrape-token:}") String scrapeToken) throws Exception {
        return http
                .securityMatcher("/actuator/prometheus", "/monitoring/alerts")
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.anyRequest().access((authentication, context) ->
                        new AuthorizationDecision(MetricsScrapeToken.matches(context.getRequest().getHeader("Authorization"), scrapeToken))))
                .build();
    }

    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            AuthTokenFilter authTokenFilter,
            RateLimitFilter rateLimitFilter,
            IdempotencyFilter idempotencyFilter,
            ActuatorAccessFilter actuatorAccessFilter
    ) throws Exception {
        return http
                .csrf(csrf -> csrf.disable())
                .cors(Customizer.withDefaults())
                .headers(headers -> headers
                        .contentTypeOptions(Customizer.withDefaults())
                        .frameOptions(frame -> frame.deny())
                        .referrerPolicy(referrer -> referrer.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
                        .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'none'; frame-ancestors 'none'")))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .addFilterBefore(authTokenFilter, UsernamePasswordAuthenticationFilter.class)
                // Runs after AuthTokenFilter so it can key the budget by authenticated user
                // (SecurityContext is already populated), falling back to IP only for
                // anonymous/authentication-attempt requests.
                .addFilterAfter(rateLimitFilter, AuthTokenFilter.class)
                .addFilterAfter(idempotencyFilter, RateLimitFilter.class)
                .addFilterAfter(actuatorAccessFilter, IdempotencyFilter.class)
                .authorizeHttpRequests(auth -> auth
                        // Only the initial REQUEST dispatch is authenticated and authorized. Async completion (SSE stream
                        // ended/failed) and the container's ERROR dispatch re-enter the chain with an empty security
                        // context, so requiring authentication there produced a spurious "Access Denied" after the
                        // response was already committed. Nothing new is exposed: the request itself was already checked.
                        .dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        // Read-only address translation, including old links opened before sign-in.
                        // Returns identifiers only; domain authentication, object scope and tokens remain mandatory.
                        .requestMatchers(HttpMethod.POST, "/public-identifiers/resolve").permitAll()
                        .requestMatchers(
                                "/auth/**",
                                "/branding",
                                "/branding/logo",
                                "/branding/auth-background-video/*",
                                // Home-screen shortcut: a phone reads the manifest and the icon before anyone signs in
                                "/branding/pwa/**",
                                "/system/environment",
                                // the Maintenance Mode switch only (read by the maintenance page before anyone signs in)
                                "/system/maintenance-status",
                                "/localization",
                                "/health",
                                // Controlled-copy portal links authenticate with
                                // their signed record token/password, not an
                                // eQMS session. Keep all other controlled-copy
                                // endpoints protected by the normal session.
                                "/controlled-copies/*/preview",
                                "/controlled-copies/*/preview/**",
                                "/controlled-copies/*/download",
                                // Reached by the onlyoffice-documentserver container itself, not a
                                // browser session -- authenticated by the revision-scoped JWT
                                // token query param instead (see OnlyOfficeController).
                                "/onlyoffice/**"
                        ).permitAll()
                        // Reports of the server's backup jobs (DEC-BACKUP-2026-12-04-01): no session; the controller accepts a report only
                        // from an allowed address and with the report key.
                        .requestMatchers(HttpMethod.POST, "/integrations/backup-reports").permitAll()
                        .anyRequest().authenticated())
                .build();
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(
            @Value("${app.cors.allowed-origins:http://localhost:5173,http://localhost:4173,http://localhost:3000}") String allowedOrigins
    ) {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(List.of(allowedOrigins.split(",")));
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        // Content-Disposition: without this, the browser can fetch a file download but JS can't read
        // its filename cross-origin (frontend :3000 -> backend :5000 in dev), so any download that
        // names itself from that header (e.g. the DCO batch ZIP) falls back to a generic/UUID name.
        configuration.setExposedHeaders(List.of("Location", "Content-Disposition"));
        configuration.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}
