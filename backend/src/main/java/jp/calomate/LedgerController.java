package jp.calomate;

import jakarta.validation.Valid;
import java.security.Principal;
import java.time.LocalDate;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/internal/v1")
class LedgerController {
    private final LedgerService service;
    LedgerController(LedgerService service) {
        this.service = service;
    }

    @GetMapping("/ledger")
    LedgerService.Snapshot read(Principal user) {
        return service.read(user.getName());
    }

    @PutMapping("/ledger")
    Map<String, UUID> save(Principal user,
                           @Valid @RequestBody LedgerService.Snapshot data) {
        return Map.of("revision", service.save(user.getName(), data));
    }

    @GetMapping("/ledger/daily-totals")
    ResponseEntity<List<LedgerService.DailyTotals>> dailyTotals(
            Principal user, @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
            @RequestParam int days, @RequestParam UUID revision) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(service.dailyTotals(user.getName(), end, days, revision));
    }

    @GetMapping("/meals")
    List<Meal> list(Principal user, @RequestParam(required = false) LocalDate date) {
        return service.list(user.getName(), date);
    }

    @GetMapping("/meals/{id}")
    Meal get(Principal user, @PathVariable UUID id) {
        return service.get(user.getName(), id);
    }

    @PostMapping("/meals")
    @ResponseStatus(CREATED)
    Meal add(Principal user, @Valid @RequestBody Meal meal) {
        return service.add(user.getName(), meal);
    }

    @PutMapping("/meals/{id}")
    Meal update(Principal user, @PathVariable UUID id, @Valid @RequestBody Meal meal) {
        return service.update(user.getName(), id, meal);
    }

    @DeleteMapping("/meals/{id}")
    @ResponseStatus(NO_CONTENT)
    void delete(Principal user, @PathVariable UUID id) {
        service.delete(user.getName(), id);
    }

    @ExceptionHandler({OptimisticLockingFailureException.class, DataIntegrityViolationException.class})
    @ResponseStatus(CONFLICT)
    void conflict() {}
}
