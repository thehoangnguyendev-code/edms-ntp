package com.eqms;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;

/** A person looked up by name alone: one account is answered, none is empty, and two accounts with the same name are refused. */
class UserNameLookupTest {
    private final UserAccountRepository repository = mock(UserAccountRepository.class, CALLS_REAL_METHODS);

    @Test
    void one_account_with_the_name_is_returned() {
        UserAccount user = new UserAccount();
        doReturn(List.of(user)).when(repository).findAllByFullNameIgnoreCase("Nguyen Van A");
        assertThat(repository.findByFullNameIgnoreCase("Nguyen Van A")).contains(user);
    }

    @Test
    void no_account_with_the_name_is_empty() {
        doReturn(List.of()).when(repository).findAllByFullNameIgnoreCase("Nobody");
        assertThat(repository.findByFullNameIgnoreCase("Nobody")).isEmpty();
    }

    @Test
    void two_accounts_with_the_same_name_are_refused_and_neither_is_chosen() {
        doReturn(List.of(new UserAccount(), new UserAccount())).when(repository).findAllByFullNameIgnoreCase("Nguyen Van A");
        assertThatThrownBy(() -> repository.findByFullNameIgnoreCase("Nguyen Van A"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("More than one user is named");
    }
}
