package com.stockage.auth;

import com.stockage.demo.DemoDataSeeder;
import com.stockage.user.UserProfileDto;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    public record DemoAccountHint(String label, String email, String password) {}
    public record AuthConfigResponse(boolean demoMode, List<DemoAccountHint> demoAccounts) {}

    private final AuthService authService;
    private final boolean demoEnabled;

    public AuthController(
            AuthService authService,
            @Value("${app.demo.enabled:false}") boolean demoEnabled
    ) {
        this.authService = authService;
        this.demoEnabled = demoEnabled;
    }

    @GetMapping("/config")
    public ResponseEntity<AuthConfigResponse> config() {
        List<DemoAccountHint> accounts = demoEnabled
                ? List.of(
                        new DemoAccountHint("Alex (Owner)", DemoDataSeeder.DEMO_OWNER_EMAIL, DemoDataSeeder.DEMO_PASSWORD),
                        new DemoAccountHint("Sam (Teammate)", DemoDataSeeder.DEMO_TEAMMATE_EMAIL, DemoDataSeeder.DEMO_PASSWORD)
                )
                : List.of();
        return ResponseEntity.ok(new AuthConfigResponse(demoEnabled, accounts));
    }

    @PostMapping("/register")
    public ResponseEntity<AuthDtos.AuthResponse> register(@Valid @RequestBody AuthDtos.RegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.register(request));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthDtos.AuthResponse> login(@Valid @RequestBody AuthDtos.LoginRequest request) {
        return ResponseEntity.ok(authService.login(request));
    }

    @GetMapping("/me")
    public ResponseEntity<UserProfileDto> me(@AuthenticationPrincipal AuthenticatedUser user) {
        return ResponseEntity.ok(authService.getProfile(user.id()));
    }
}
