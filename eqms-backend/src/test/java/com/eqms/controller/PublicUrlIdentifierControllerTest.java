package com.eqms.controller;

import com.eqms.auth.*;
import com.eqms.config.SecurityConfig;
import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Answers;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.junit.jupiter.SpringExtension;
import org.springframework.test.context.web.WebAppConfiguration;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import java.util.List;
import java.util.UUID;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(SpringExtension.class)
@WebAppConfiguration
@ContextConfiguration(classes = PublicUrlIdentifierControllerTest.Fixture.class)
class PublicUrlIdentifierControllerTest {
    private static final String ID = "9cf5e728-3d7d-4532-ae0a-234e422668fa";
    @Autowired WebApplicationContext context;
    @Autowired JdbcTemplate jdbc;
    MockMvc mvc;

    @Configuration @EnableWebMvc @EnableWebSecurity @EnableMethodSecurity
    @Import({ SecurityConfig.class, PublicUrlIdentifierController.class, ProtectedFixture.class })
    static class Fixture {
        @Bean JdbcTemplate jdbc() { return mock(JdbcTemplate.class); }
        @Bean AuthTokenFilter auth() { return passthrough(AuthTokenFilter.class); }
        @Bean RateLimitFilter rate() { return passthrough(RateLimitFilter.class); }
        @Bean IdempotencyFilter idempotency() { return passthrough(IdempotencyFilter.class); }
        @Bean ActuatorAccessFilter actuator() { return passthrough(ActuatorAccessFilter.class); }
        static <T extends Filter> T passthrough(Class<T> type) {
            return mock(type, invocation -> {
                if (invocation.getMethod().getName().equals("doFilter")) {
                    ((FilterChain) invocation.getArgument(2)).doFilter((ServletRequest) invocation.getArgument(0), (ServletResponse) invocation.getArgument(1));
                    return null;
                }
                return Answers.RETURNS_DEFAULTS.answer(invocation);
            });
        }
    }
    @RestController static class ProtectedFixture {
        @GetMapping("/documents/{id}") @PreAuthorize("hasAuthority('documents.view')")
        public String document() { return "protected"; }
    }
    @BeforeEach void setup() { reset(jdbc); mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build(); }

    @Test void anonymousResolutionReturnsIdentifiersOnlyAndDoesNotAuthorizeDomainAccess() throws Exception {
        when(jdbc.query(anyString(), any(RowMapper.class), any(Object[].class))).thenReturn(List.of(new PublicUrlIdentifierController.Identifier(UUID.fromString(ID), "k7P2mQ9xR4vN")));
        mvc.perform(post("/public-identifiers/resolve").contentType("application/json").content("{\"identifiers\":[\"" + ID + "\"]}"))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$[0].publicId").value("k7P2mQ9xR4vN"))
            .andExpect(jsonPath("$[0].uuid").value(ID)).andExpect(jsonPath("$[0].title").doesNotExist());
        mvc.perform(get("/documents/" + ID)).andExpect(status().isForbidden());
        mvc.perform(get("/documents/" + ID).with(user("without-permission"))).andExpect(status().isForbidden());
        mvc.perform(get("/documents/" + ID).with(user("allowed").authorities(new org.springframework.security.core.authority.SimpleGrantedAuthority("documents.view"))))
            .andExpect(status().isOk());
        verify(jdbc, never()).update(anyString(), any(Object[].class));
    }
    @Test void unknownIdentifiersAreNotAllocatedAndCodesRemainCaseSensitive() throws Exception {
        when(jdbc.query(anyString(), any(RowMapper.class), any(Object[].class))).thenReturn(List.of());
        mvc.perform(post("/public-identifiers/resolve").contentType("application/json").content("{\"identifiers\":[\"0123456789aB\"]}"))
            .andExpect(status().isOk()).andExpect(content().json("[]"));
        verify(jdbc).query(contains("public_id IN"), any(RowMapper.class), eq("0123456789aB"));
        verify(jdbc, never()).update(anyString(), any(Object[].class));
    }
    @Test void invalidAndOversizedBatchesAreRejectedBeforeDatabaseAccess() throws Exception {
        for (var body : List.of("{}", "{\"identifiers\":[null]}", "{\"identifiers\":[\"bad\"]}", "{\"identifiers\":[\"' OR 1=1 --\"]}",
                "{\"identifiers\":[" + String.join(",", java.util.Collections.nCopies(65, "\"0123456789aB\"")) + "]}")) {
            mvc.perform(post("/public-identifiers/resolve").contentType("application/json").content(body)).andExpect(status().isBadRequest());
        }
        verifyNoInteractions(jdbc);
    }
    @Test void onlyTheExactReadOnlyPostRouteIsPublic() throws Exception {
        mvc.perform(get("/public-identifiers/resolve")).andExpect(status().isForbidden());
        mvc.perform(post("/public-identifiers/delete")).andExpect(status().isForbidden());
        mvc.perform(post("/documents/delete")).andExpect(status().isForbidden());
        verifyNoInteractions(jdbc);
    }
}
