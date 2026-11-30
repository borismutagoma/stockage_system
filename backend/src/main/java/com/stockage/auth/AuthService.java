package com.stockage.auth;

import com.stockage.common.ApiException;
import com.stockage.common.StorageProperties;
import com.stockage.space.SpaceService;
import com.stockage.user.User;
import com.stockage.user.UserProfileDto;
import com.stockage.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final StorageProperties storageProperties;
    private final SpaceService spaceService;

    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            StorageProperties storageProperties,
            SpaceService spaceService
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.storageProperties = storageProperties;
        this.spaceService = spaceService;
    }

    @Transactional
    public AuthDtos.AuthResponse register(AuthDtos.RegisterRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ApiException(HttpStatus.CONFLICT, "An account with this email already exists");
        }

        User user = new User();
        user.setEmail(normalizedEmail);
        user.setUsername(request.username().trim());
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setStorageQuotaBytes(storageProperties.getDefaultQuotaBytes());
        user.setStorageUsedBytes(0L);

        User saved = userRepository.save(user);
        spaceService.ensureDefaultSpace(saved.getId());
        String token = jwtService.generateAccessToken(saved);
        return AuthDtos.AuthResponse.bearer(token, UserProfileDto.from(saved));
    }

    @Transactional(readOnly = true)
    public AuthDtos.AuthResponse login(AuthDtos.LoginRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase();
        User user = userRepository.findByEmailIgnoreCase(normalizedEmail)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password"));

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }

        String token = jwtService.generateAccessToken(user);
        return AuthDtos.AuthResponse.bearer(token, UserProfileDto.from(user));
    }

    @Transactional(readOnly = true)
    public UserProfileDto getProfile(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));
        return UserProfileDto.from(user);
    }
}
