package jp.calomate;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import jp.calomate.Portion.Nutrient;

@Service
public class NutritionService {
    public Map<Nutrient, Double> total(List<Portion> items) {
        var totals = new EnumMap<Nutrient, Double>(Nutrient.class);
        Portion.REQUIRED.forEach(key -> totals.put(key, 0.0));
        for (var item : items) {
            double factor = item.amount() / 100.0;
            // 未記録の微量栄養素と、記録値が 0 の場合を区別する。
            item.per100().forEach((key, value) ->
                totals.merge(key, value * factor, Double::sum));
        }
        return totals;
    }
}
