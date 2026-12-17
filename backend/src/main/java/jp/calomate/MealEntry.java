package jp.calomate;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "meal_entry",
    uniqueConstraints = @UniqueConstraint(columnNames = {"owner_id", "meal_id"}),
    indexes = @Index(columnList = "owner_id,meal_date"))
class MealEntry {
    @Id @GeneratedValue
    Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "owner_id")
    Ledger ledger;

    @Column(name = "meal_id", nullable = false)
    UUID mealId;
    @Column(name = "meal_date", nullable = false)
    LocalDate date;
    int position;
    @Enumerated(EnumType.STRING)
    Meal.Slot slot;
    String name;
    double amount;
    String ref;
    @JdbcTypeCode(SqlTypes.JSON)
    Map<Portion.Nutrient, Double> per100;
    String foodId;
    @Enumerated(EnumType.STRING)
    Meal.Source source;

    protected MealEntry() {}

    MealEntry(Ledger ledger) {
        this.ledger = ledger;
    }

    void assign(Meal meal, int position) {
        this.position = position;
        mealId = meal.id();
        date = meal.date();
        slot = meal.meal();
        name = meal.name();
        amount = meal.amount();
        ref = meal.ref();
        per100 = meal.per100();
        foodId = meal.foodId();
        source = meal.source();
    }

    Meal view() {
        return new Meal(mealId, date, slot, name, amount, ref, per100, foodId, source);
    }
}
