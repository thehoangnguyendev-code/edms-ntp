package com.eqms.dto.settings;

import org.springframework.data.domain.Page;
import java.util.List;

/** Preserve the existing zero-based JSON contract independently of Spring Data serializers. */
public record AccessProfilePage(List<AccessProfileResponse> content, Paging pageable, boolean last,
        long totalElements, int totalPages, int size, int number, Sorting sort, boolean first,
        int numberOfElements, boolean empty) {
    public record Sorting(boolean empty, boolean sorted, boolean unsorted) {}
    public record Paging(int pageNumber, int pageSize, Sorting sort, long offset, boolean paged, boolean unpaged) {}

    public static AccessProfilePage from(Page<AccessProfileResponse> page) {
        var s = page.getSort();
        var sort = new Sorting(s.isEmpty(), s.isSorted(), s.isUnsorted());
        var p = page.getPageable();
        var paging = new Paging(p.getPageNumber(), p.getPageSize(), sort, p.getOffset(), p.isPaged(), p.isUnpaged());
        return new AccessProfilePage(page.getContent(), paging, page.isLast(), page.getTotalElements(),
                page.getTotalPages(), page.getSize(), page.getNumber(), sort, page.isFirst(),
                page.getNumberOfElements(), page.isEmpty());
    }
}
