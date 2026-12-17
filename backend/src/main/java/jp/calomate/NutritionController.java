package jp.calomate;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
public class NutritionController {
    private final NutritionService service;

    public NutritionController(NutritionService service) {
        this.service = service;
    }

    record Request(@NotNull @Size(max = 500) List<@NotNull @Valid Portion> items) {}

    @PostMapping("/api/nutrition/totals")
    public Map<Portion.Nutrient, Double> total(@Valid @RequestBody Request request) {
        return service.total(request.items());
    }
}
