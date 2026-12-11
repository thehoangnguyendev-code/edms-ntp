package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import com.eqms.security.AdministrativeOperationCatalog;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.MethodParameter;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** Every lookup of the assistant is a reading request that exists, takes the parameters it names, and is marked when it is administrative. */
@SpringBootTest
class AssistantLookupCatalogIntegrationTest {

    @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mapping;

    private static String shape(String path) {
        return path.replaceAll("\\{[^}]+}", "{}");
    }

    private Map<String, HandlerMethod> readingRequests() {
        return mapping.getHandlerMethods().entrySet().stream()
                .filter(e -> e.getKey().getMethodsCondition().getMethods().contains(RequestMethod.GET))
                .flatMap(e -> patterns(e.getKey()).stream().map(path -> Map.entry(shape(path), e.getValue())))
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue, (a, b) -> a));
    }

    private static java.util.Set<String> patterns(RequestMappingInfo info) {
        return info.getPatternValues();
    }

    @Test
    void everyLookupIsAGetOfTheApplication_withItsParameters_andItsAdministrativeMark() {
        Map<String, HandlerMethod> requests = readingRequests();
        List<String> wrong = new ArrayList<>();
        for (AssistantLookups.Lookup lookup : AssistantLookups.CATALOG) {
            HandlerMethod handler = requests.get(shape(lookup.path()));
            if (handler == null) {
                wrong.add(lookup.name() + ": no GET " + lookup.path());
                continue;
            }
            boolean administrative = AdministrativeOperationCatalog.isReviewedAdministrativeMethod(handler.getBeanType(), handler.getMethod().getName());
            if (administrative != lookup.administrative()) wrong.add(lookup.name() + ": administrative is " + administrative);
            java.util.Set<String> taken = new java.util.HashSet<>();
            boolean open = false;
            for (MethodParameter parameter : handler.getMethodParameters()) {
                parameter.initParameterNameDiscovery(new org.springframework.core.DefaultParameterNameDiscoverer());
                RequestParam named = parameter.getParameterAnnotation(RequestParam.class);
                if (named != null && !Map.class.isAssignableFrom(parameter.getParameterType())) {
                    taken.add(!named.name().isEmpty() ? named.name() : !named.value().isEmpty() ? named.value() : parameter.getParameterName());
                } else if (named != null || parameter.getParameterAnnotations().length == 0
                        || parameter.hasParameterAnnotation(org.springframework.web.bind.annotation.ModelAttribute.class)) {
                    // an object filled from the query: its fields are the parameters
                    if (named != null || !parameter.getParameterType().getName().startsWith("com.eqms.")) open |= named != null;
                    else for (Class<?> type = parameter.getParameterType(); type != Object.class && type != null; type = type.getSuperclass()) {
                        for (var field : type.getDeclaredFields()) taken.add(field.getName());
                    }
                }
            }
            if (!open) lookup.params().stream().filter(p -> !taken.contains(p)).forEach(p -> wrong.add(lookup.name() + ": no parameter " + p + " in " + taken));
        }
        assertThat(wrong).isEmpty();
    }
}
