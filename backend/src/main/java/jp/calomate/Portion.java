package jp.calomate;

import jakarta.validation.constraints.*;
import java.util.Map;
import java.util.Set;

public record Portion(
    @NotNull @Positive @Max(100000) Double amount,
    @NotNull Map<Nutrient, @NotNull @PositiveOrZero @Max(1000000000) Double> per100
) {
    enum Nutrient {
        kcal, protein, fat, carbs, fiber, sugar, saturatedFat, sodium, cholesterol,
        potassium, calcium, iron, magnesium, zinc, phosphorus, vitaminA, vitaminC,
        vitaminD, vitaminE, vitaminK, vitaminB1, vitaminB2, vitaminB6, vitaminB12, folate
    }

    static final Set<Nutrient> REQUIRED = Set.of(
        Nutrient.kcal, Nutrient.protein, Nutrient.fat, Nutrient.carbs
    );

    @AssertTrue
    public boolean isComplete() {
        return per100 != null && per100.keySet().containsAll(REQUIRED);
    }
}
