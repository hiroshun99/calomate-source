package jp.calomate;

import java.time.LocalDate;
import java.util.*;
import org.springframework.data.jpa.repository.JpaRepository;

interface MealRepository extends JpaRepository<MealEntry, Long> {
    List<MealEntry> findByLedgerOwnerIdOrderByPosition(String owner);
    List<MealEntry> findByLedgerOwnerIdAndDateOrderByPosition(String owner, LocalDate date);
    List<MealEntry> findByLedgerOwnerIdAndDateBetweenOrderByDateAscPositionAsc(
            String owner, LocalDate first, LocalDate last);
    Optional<MealEntry> findByLedgerOwnerIdAndMealId(String owner, UUID id);
}
