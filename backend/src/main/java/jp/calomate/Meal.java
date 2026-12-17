package jp.calomate;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.Valid;
import java.util.Map;
import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.UUID;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record Meal(
    @NotNull UUID id,
    @NotNull LocalDate date,
    @NotNull Slot meal,
    @NotBlank @Size(max = 255) String name,
    Double amount,
    @NotNull @Pattern(regexp = "100g|serving") String ref,
    Map<Portion.Nutrient, Double> per100,
    @Size(max = 255) String foodId,
    @NotNull Source source
) {
    public enum Slot { breakfast, lunch, dinner, snack }
    public enum Source { search, barcode, photo, text, voice, custom, recipe, template, copy, sample }

    // 計算APIと保存APIで分量・栄養値の制約を共有する。
    @Valid
    @JsonIgnore
    public Portion getPortion() {
        return new Portion(amount, per100);
    }
}
