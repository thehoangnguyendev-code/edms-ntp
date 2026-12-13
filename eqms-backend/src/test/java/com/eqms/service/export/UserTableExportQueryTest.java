package com.eqms.service.export;

import com.eqms.auth.CurrentUserService;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.UserManagementService;
import com.eqms.util.DateTimeFormatUtils;
import jakarta.persistence.criteria.*;
import org.junit.jupiter.api.*;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.test.util.ReflectionTestUtils;
import java.time.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class UserTableExportQueryTest {
    UserManagementService service=mock(UserManagementService.class,CALLS_REAL_METHODS);
    UserAccountRepository repository=mock(UserAccountRepository.class);
    CurrentUserService current=mock(CurrentUserService.class);
    @BeforeEach void setup() {
        ReflectionTestUtils.setField(service,"userRepository",repository);
        ReflectionTestUtils.setField(service,"currentUserService",current);
        when(current.requireCurrentUser()).thenReturn(new UserAccount());
    }
    @SuppressWarnings("unchecked")
    @Test void lastUpdatedRangeAndSortExecuteInTheSameRepositoryQueryAsTheRegister() {
        when(repository.findAll(any(Specification.class),any(Pageable.class))).thenReturn(Page.empty());
        service.getUsers(1,500,null,null,null,null,null,null,null,null,null,null,null,null,null,"lastUpdated","asc",false,"2026-11-01","2026-11-14");
        var spec=ArgumentCaptor.forClass(Specification.class);
        var pageable=ArgumentCaptor.forClass(Pageable.class);
        verify(repository).findAll(spec.capture(),pageable.capture());
        assertThat(pageable.getValue().getSort().getOrderFor("updatedAt")).isNotNull();
        assertThat(pageable.getValue().getSort().getOrderFor("id")).isNotNull();
        Root<UserAccount> root=mock(Root.class);
        Path<Instant> updated=mock(Path.class);
        when(root.<Instant>get("updatedAt")).thenReturn(updated);
        CriteriaBuilder cb=mock(CriteriaBuilder.class);
        spec.getValue().toPredicate(root,mock(CriteriaQuery.class),cb);
        verify(cb).greaterThanOrEqualTo(updated,LocalDate.of(2026,11,1).atStartOfDay(DateTimeFormatUtils.ZONE).toInstant());
        verify(cb).lessThan(updated,LocalDate.of(2026,11,15).atStartOfDay(DateTimeFormatUtils.ZONE).toInstant());
    }
    @Test void invalidOrReversedUpdatedRangeDoesNotSilentlyExportEveryUser() {
        assertThatThrownBy(()->service.getUsers(1,500,null,null,null,null,null,null,null,null,null,null,null,null,null,"lastUpdated","asc",false,"2026-11-15","2026-11-01"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("Last Updated");
        assertThatThrownBy(()->service.getUsers(1,500,null,null,null,null,null,null,null,null,null,null,null,null,null,"lastUpdated","asc",false,"invalid",null))
                .isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(repository);
    }
    @SuppressWarnings("unchecked")
    @Test void theGenderFilterNarrowsTheSameQueryAndAcceptsOnlyTheStoredValues() {
        when(repository.findAll(any(Specification.class),any(Pageable.class))).thenReturn(Page.empty());
        service.getUsers(1,10,null,null,null,null,null,null,null,null,null,null,null,null,null,"employeeCode","asc",false,null,null,"Female");
        var spec=ArgumentCaptor.forClass(Specification.class);
        verify(repository).findAll(spec.capture(),any(Pageable.class));
        Root<UserAccount> root=mock(Root.class);
        Path<Object> gender=mock(Path.class);
        when(root.get("gender")).thenReturn(gender);
        CriteriaBuilder cb=mock(CriteriaBuilder.class);
        spec.getValue().toPredicate(root,mock(CriteriaQuery.class),cb);
        verify(cb).equal(gender,"Female");

        assertThatThrownBy(()->service.getUsers(1,10,null,null,null,null,null,null,null,null,null,null,null,null,null,"employeeCode","asc",false,null,null,"Unknown"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("gender");
    }
    @SuppressWarnings("unchecked")
    @Test void theMfaFilterUsesTheSameTwoFlagsAsTheListColumn() {
        when(repository.findAll(any(Specification.class),any(Pageable.class))).thenReturn(Page.empty());
        for (String value : new String[]{"app","email","none"}) {
            service.getUsers(1,10,null,null,null,null,null,null,null,null,null,null,null,null,null,"employeeCode","asc",false,null,null,null,value);
        }
        var spec=ArgumentCaptor.forClass(Specification.class);
        verify(repository,times(3)).findAll(spec.capture(),any(Pageable.class));
        Path<Boolean> app=mock(Path.class);
        Path<Boolean> email=mock(Path.class);
        for (Specification<UserAccount> each : spec.getAllValues()) {
            Root<UserAccount> root=mock(Root.class);
            when(root.<Boolean>get("mfaEnabled")).thenReturn(app);
            when(root.<Boolean>get("mfaEmailFallbackEnabled")).thenReturn(email);
            CriteriaBuilder cb=mock(CriteriaBuilder.class);
            each.toPredicate(root,mock(CriteriaQuery.class),cb);
            if (spec.getAllValues().indexOf(each) == 0) { verify(cb).isTrue(app); verify(cb,never()).isTrue(email); }
            if (spec.getAllValues().indexOf(each) == 1) { verify(cb).isTrue(email); verify(cb,never()).isTrue(app); }
            if (spec.getAllValues().indexOf(each) == 2) { verify(cb).isFalse(app); verify(cb).isFalse(email); }
        }
        assertThatThrownBy(()->service.getUsers(1,10,null,null,null,null,null,null,null,null,null,null,null,null,null,"employeeCode","asc",false,null,null,null,"sms"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("MFA");
    }
    @SuppressWarnings("unchecked")
    @Test void noAuthenticatorAppAndRequiredNotSetUpFilterTheSameFlagsAsTheDashboardCardAndTheBadge() {
        var configuration=mock(com.eqms.service.SystemConfigurationService.class);
        ReflectionTestUtils.setField(service,"systemConfigurationService",configuration);
        when(repository.findAll(any(Specification.class),any(Pageable.class))).thenReturn(Page.empty());
        // The specification reads the system setting when the query runs, so each case is run on its own.
        assertThat(mfaFlagsTested("noapp",false)).containsExactly("isFalse(app)");
        // Required by the Admin's flag only when the whole system does not require it already.
        assertThat(mfaFlagsTested("required",false)).containsExactly("isFalse(app)","isTrue(admin)");
        assertThat(mfaFlagsTested("required",true)).containsExactly("isFalse(app)");
    }
    @SuppressWarnings("unchecked")
    private java.util.List<String> mfaFlagsTested(String filter,boolean requiredGlobally) {
        var configuration=(com.eqms.service.SystemConfigurationService)ReflectionTestUtils.getField(service,"systemConfigurationService");
        when(configuration.isMfaRequiredGlobally()).thenReturn(requiredGlobally);
        clearInvocations(repository);
        service.getUsers(1,10,null,null,null,null,null,null,null,null,null,null,null,null,null,"employeeCode","asc",false,null,null,null,filter);
        var spec=ArgumentCaptor.forClass(Specification.class);
        verify(repository).findAll(spec.capture(),any(Pageable.class));
        Path<Boolean> app=mock(Path.class);
        Path<Boolean> admin=mock(Path.class);
        Root<UserAccount> root=mock(Root.class);
        when(root.<Boolean>get("mfaEnabled")).thenReturn(app);
        when(root.<Boolean>get("mfaRequiredByAdmin")).thenReturn(admin);
        CriteriaBuilder cb=mock(CriteriaBuilder.class);
        ((Specification<UserAccount>)spec.getValue()).toPredicate(root,mock(CriteriaQuery.class),cb);
        java.util.List<String> tested=new java.util.ArrayList<>();
        try {
            verify(cb).isFalse(app); tested.add("isFalse(app)");
            if (!requiredGlobally && "required".equals(filter)) { verify(cb).isTrue(admin); tested.add("isTrue(admin)"); }
            else verify(cb,never()).isTrue(admin);
        } catch (AssertionError e) { tested.add("MISSING: "+e.getMessage()); }
        return tested;
    }
    @SuppressWarnings("unchecked")
    @Test void theMfaColumnSortsByTheTwoFlags() {
        when(repository.findAll(any(Specification.class),any(Pageable.class))).thenReturn(Page.empty());
        service.getUsers(1,10,null,null,null,null,null,null,null,null,null,null,null,null,null,"mfa","desc",false,null,null);
        var pageable=ArgumentCaptor.forClass(Pageable.class);
        verify(repository).findAll(any(Specification.class),pageable.capture());
        assertThat(pageable.getValue().getSort().getOrderFor("mfaEnabled")).isNotNull();
        assertThat(pageable.getValue().getSort().getOrderFor("mfaEmailFallbackEnabled")).isNotNull();
        assertThat(pageable.getValue().getSort().getOrderFor("id")).isNotNull();
    }
    @SuppressWarnings("unchecked")
    @Test void allGendersIsNoFilter() {
        when(repository.findAll(any(Specification.class),any(Pageable.class))).thenReturn(Page.empty());
        service.getUsers(1,10,null,null,null,null,null,null,null,null,null,null,null,null,null,"employeeCode","asc",false,null,null,"All");
        var spec=ArgumentCaptor.forClass(Specification.class);
        verify(repository).findAll(spec.capture(),any(Pageable.class));
        Root<UserAccount> root=mock(Root.class);
        spec.getValue().toPredicate(root,mock(CriteriaQuery.class),mock(CriteriaBuilder.class));
        verify(root,never()).get("gender");
    }
}
