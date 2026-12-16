package com.eqms.controller.training;

import com.eqms.service.export.ExportFileNames;
import com.eqms.util.DateTimeFormatUtils;
import org.springframework.core.MethodParameter;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Every file downloaded from Training carries the time of the export in its name (TRAINING-OPEN-QUESTIONS-2026-12-16, Q8). One place for every download, after the name of the form is made.
 * A file shown on screen (inline) keeps its name.
 */
@ControllerAdvice(basePackageClasses = TrainingDownloadNameAdvice.class)
public class TrainingDownloadNameAdvice implements ResponseBodyAdvice<Object> {

    private static final DateTimeFormatter DAY = DateTimeFormatter.BASIC_ISO_DATE;

    /** The name with the time before its extension; a day of today at the end (the variable DATE of a pattern) is replaced by it. */
    static String stamped(String name, LocalDateTime at) {
        int dot = name.lastIndexOf('.');
        String base = dot < 0 ? name : name.substring(0, dot);
        String extension = dot < 0 ? "" : name.substring(dot);
        if (base.matches(".*_\\d{8}_\\d{4}")) return name;
        String today = "_" + DAY.format(at);
        if (base.endsWith(today)) base = base.substring(0, base.length() - today.length());
        return base + "_" + ExportFileNames.stamp(at.atZone(DateTimeFormatUtils.ZONE).toInstant()) + extension;
    }

    @Override
    public boolean supports(MethodParameter returnType, Class<? extends HttpMessageConverter<?>> converterType) {
        return true;
    }

    @Override
    public Object beforeBodyWrite(Object body, MethodParameter returnType, MediaType contentType, Class<? extends HttpMessageConverter<?>> converterType,
                                  ServerHttpRequest request, ServerHttpResponse response) {
        String header = response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION);
        if (header != null) {
            ContentDisposition disposition = ContentDisposition.parse(header);
            if (disposition.isAttachment() && disposition.getFilename() != null) {
                String name = stamped(disposition.getFilename(), LocalDateTime.now(DateTimeFormatUtils.ZONE));
                ContentDisposition.Builder builder = ContentDisposition.attachment();
                if (disposition.getCharset() == null) builder.filename(name);
                else builder.filename(name, disposition.getCharset());
                response.getHeaders().set(HttpHeaders.CONTENT_DISPOSITION, builder.build().toString());
            }
        }
        return body;
    }
}
