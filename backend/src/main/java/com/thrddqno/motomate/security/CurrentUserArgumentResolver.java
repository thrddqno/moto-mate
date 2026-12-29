package com.thrddqno.motomate.security;

import com.thrddqno.motomate.entity.User;
import com.thrddqno.motomate.config.SingleOwnerProperties;
import com.thrddqno.motomate.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.core.MethodParameter;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.util.UUID;

@Component
@RequiredArgsConstructor
public class CurrentUserArgumentResolver implements HandlerMethodArgumentResolver {

    private final UserRepository userRepository;
    private final SingleOwnerProperties singleOwner;

    @Override
    public boolean supportsParameter(MethodParameter parameter) {
        return parameter.hasParameterAnnotation(CurrentUser.class);
    }

    @Override
    @Transactional
    public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                                  NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
        if (singleOwner.isEnabled()) {
            return userRepository.findById(singleOwner.getUserId())
                    .orElseThrow(() -> new IllegalStateException("Configured owner is unavailable"))
                    .getId();
        }
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null) {
            return null;
        }
        FirebasePrincipal principal = (FirebasePrincipal) authentication.getPrincipal();
        User user = userRepository.findByFirebaseUid(principal.uid())
                .orElseGet(() -> userRepository.save(
                        User.builder()
                                .firebaseUid(principal.uid())
                                .build()));
        return user.getId();
    }
}
