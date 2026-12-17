package jp.calomate;

import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import static jp.calomate.Portion.Nutrient.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@Service
@Transactional
class LedgerService {
    private static final int MAX_MEALS = 10000;

    record Snapshot(UUID revision, @NotNull ObjectNode metadata,
                    @NotNull @Size(max = MAX_MEALS) List<@NotNull @Valid Meal> logs) {}

    record DailyTotals(LocalDate date, double kcal, double protein, double fat, double carbs) {}

    private final LedgerRepository ledgers;
    private final MealRepository meals;
    private final NutritionService nutrition;

    LedgerService(LedgerRepository ledgers, MealRepository meals, NutritionService nutrition) {
        this.ledgers = ledgers;
        this.meals = meals;
        this.nutrition = nutrition;
    }

    @Transactional(readOnly = true)
    public Snapshot read(String owner) {
        Ledger ledger = required(owner);
        return new Snapshot(ledger.revision, ledger.metadata,
                ledger.entries.stream().map(MealEntry::view).toList());
    }

    public UUID save(String owner, Snapshot data) {
        var existing = ledgers.findById(owner);
        if (!Objects.equals(existing.map(row -> row.revision).orElse(null), data.revision())) {
            throw new ResponseStatusException(CONFLICT);
        }
        Set<UUID> ids = new HashSet<>();
        if (data.metadata().has("logs") || data.logs().stream().anyMatch(meal -> !ids.add(meal.id()))) {
            throw new ResponseStatusException(BAD_REQUEST);
        }
        Ledger ledger = existing.orElseGet(() -> new Ledger(owner));
        ledger.metadata = data.metadata();
        ledger.replace(data.logs());
        ledger.revision = UUID.randomUUID();
        return ledgers.saveAndFlush(ledger).revision;
    }

    // The revision and its meals must come from one consistent read snapshot.
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public List<DailyTotals> dailyTotals(String owner, LocalDate end, int days, UUID revision) {
        if ((days != 7 && days != 30) || end.getYear() < 1000 || end.getYear() > 9999) {
            throw new ResponseStatusException(BAD_REQUEST);
        }
        if (!ledgers.findById(owner).map(row -> revision.equals(row.revision)).orElse(false)) {
            throw new ResponseStatusException(CONFLICT);
        }
        LocalDate start = end.minusDays(days - 1);
        Map<LocalDate, List<Portion>> grouped = new HashMap<>();
        for (MealEntry meal : meals.findByLedgerOwnerIdAndDateBetweenOrderByDateAscPositionAsc(owner, start, end)) {
            grouped.computeIfAbsent(meal.date, date -> new ArrayList<>()).add(new Portion(meal.amount, meal.per100));
        }
        return start.datesUntil(end.plusDays(1)).map(date -> {
            var total = nutrition.total(grouped.getOrDefault(date, List.of()));
            return new DailyTotals(date, total.get(kcal), total.get(protein), total.get(fat), total.get(carbs));
        }).toList();
    }

    @Transactional(readOnly = true)
    public List<Meal> list(String owner, LocalDate date) {
        var rows = date == null ? meals.findByLedgerOwnerIdOrderByPosition(owner)
                : meals.findByLedgerOwnerIdAndDateOrderByPosition(owner, date);
        return rows.stream().map(MealEntry::view).toList();
    }

    @Transactional(readOnly = true)
    public Meal get(String owner, UUID id) {
        return entry(owner, id).view();
    }

    public Meal add(String owner, Meal meal) {
        Ledger ledger = ledgers.findById(owner).orElseGet(() -> new Ledger(owner));
        if (ledger.entries.stream().anyMatch(row -> row.mealId.equals(meal.id()))) {
            throw new ResponseStatusException(CONFLICT);
        }
        if (ledger.entries.size() >= MAX_MEALS) throw new ResponseStatusException(BAD_REQUEST);
        var row = new MealEntry(ledger);
        row.assign(meal, ledger.entries.size());
        ledger.entries.add(row);
        ledger.revision = UUID.randomUUID();
        ledgers.saveAndFlush(ledger);
        return meal;
    }

    public Meal update(String owner, UUID id, Meal meal) {
        if (!id.equals(meal.id())) throw new ResponseStatusException(BAD_REQUEST);
        Ledger ledger = required(owner);
        MealEntry row = entry(owner, id);
        row.assign(meal, row.position);
        ledger.revision = UUID.randomUUID();
        return row.view();
    }

    public void delete(String owner, UUID id) {
        Ledger ledger = required(owner);
        ledger.entries.remove(entry(owner, id));
        for (int i = 0; i < ledger.entries.size(); i++) ledger.entries.get(i).position = i;
        ledger.revision = UUID.randomUUID();
    }

    private Ledger required(String owner) {
        return ledgers.findById(owner).orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
    }

    private MealEntry entry(String owner, UUID id) {
        return meals.findByLedgerOwnerIdAndMealId(owner, id)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
    }
}
