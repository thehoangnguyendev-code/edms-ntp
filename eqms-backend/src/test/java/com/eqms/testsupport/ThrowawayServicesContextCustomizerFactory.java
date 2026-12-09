package com.eqms.testsupport;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.MapPropertySource;
import org.springframework.test.context.ContextConfigurationAttributes;
import org.springframework.test.context.ContextCustomizer;
import org.springframework.test.context.ContextCustomizerFactory;
import org.springframework.test.context.MergedContextConfiguration;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * Every Spring test gets its own PostgreSQL and Redis that are removed after the run, and no object storage, so a test never writes into
 * the databases or the object storage of a running environment. Registered in META-INF/spring.factories.
 * To run against a database of your own (for example a copy of DEV), set SPRING_DATASOURCE_URL: nothing is started then.
 */
public class ThrowawayServicesContextCustomizerFactory implements ContextCustomizerFactory {

    @Override
    public ContextCustomizer createContextCustomizer(Class<?> testClass, List<ContextConfigurationAttributes> configAttributes) {
        return new Customizer();
    }

    /** All instances are equal, so test classes keep sharing a cached context. */
    private static final class Customizer implements ContextCustomizer {
        @Override
        public void customizeContext(ConfigurableApplicationContext context, MergedContextConfiguration mergedConfig) {
            if (System.getenv("SPRING_DATASOURCE_URL") != null || System.getenv("EQMS_ASYNC_TEST_DB") != null) return;
            context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("throwawayServices", Services.PROPERTIES));
        }

        @Override
        public boolean equals(Object other) {
            return other instanceof Customizer;
        }

        @Override
        public int hashCode() {
            return Customizer.class.hashCode();
        }
    }

    /** Started once for the whole run, on first use; Testcontainers removes them when the JVM ends. */
    private static final class Services {
        static final Map<String, Object> PROPERTIES = start();

        @SuppressWarnings("resource")
        private static Map<String, Object> start() {
            PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17-alpine")
                    .withDatabaseName("eqms_test").withUsername("eqms").withPassword("eqms")
                    .withCommand("postgres", "-c", "max_connections=200");
            GenericContainer<?> redis = new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);
            postgres.start();
            redis.start();

            byte[] outboxKey = new byte[32];
            new SecureRandom().nextBytes(outboxKey);
            Map<String, Object> properties = new LinkedHashMap<>();
            properties.put("spring.datasource.url", postgres.getJdbcUrl());
            properties.put("spring.datasource.username", postgres.getUsername());
            properties.put("spring.datasource.password", postgres.getPassword());
            // some tests name these placeholders in their own properties
            properties.put("SPRING_DATASOURCE_URL", postgres.getJdbcUrl());
            properties.put("SPRING_DATASOURCE_USERNAME", postgres.getUsername());
            properties.put("SPRING_DATASOURCE_PASSWORD", postgres.getPassword());
            properties.put("spring.data.redis.url", "redis://" + redis.getHost() + ":" + redis.getMappedPort(6379));
            // no object storage: its image can no longer be downloaded, and no test needs one
            properties.put("app.minio.enabled", "false");
            properties.put("app.notifications.outbox-encryption-key", Base64.getEncoder().encodeToString(outboxKey));
            return properties;
        }
    }
}
