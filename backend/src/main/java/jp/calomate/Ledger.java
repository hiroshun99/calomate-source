package jp.calomate;

import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.persistence.*;
import java.util.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "ledger")
class Ledger {
    @Id
    String ownerId;

    @Version
    Long version;

    @JdbcTypeCode(SqlTypes.JSON)
    ObjectNode metadata;

    @OneToMany(mappedBy = "ledger", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    List<MealEntry> entries = new ArrayList<>();

    protected Ledger() {}

    Ledger(String ownerId) {
        this.ownerId = ownerId;
    }

    // 子行だけの変更でも台帳の楽観ロックを更新する。
    UUID revision = UUID.randomUUID();

    void replace(List<Meal> meals) {
        Map<UUID, MealEntry> existing = new HashMap<>();
        entries.forEach(row -> existing.put(row.mealId, row));
        for (int i = 0; i < meals.size(); i++) {
            Meal meal = meals.get(i);
            MealEntry row = existing.remove(meal.id());
            if (row == null) {
                row = new MealEntry(this);
                entries.add(row);
            }
            row.assign(meal, i);
        }
        entries.removeAll(existing.values());
        entries.sort(Comparator.comparingInt(row -> row.position));
    }
}
