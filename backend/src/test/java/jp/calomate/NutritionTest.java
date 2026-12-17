package jp.calomate;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("test")
@SpringBootTest(properties = "calomate.auth.public-key-path=")
@AutoConfigureMockMvc
class NutritionTest {
    @Autowired MockMvc mvc;

    ResultActions request(String items) throws Exception {
        return mvc.perform(post("/api/nutrition/totals").contentType("application/json")
                .content("{\"items\":[" + items + "]}"));
    }

    @Test
    void scalesAndAddsWithoutRounding() throws Exception {
        request("""
            {"amount":150,"per100":{"kcal":156,"protein":2.5,"fat":0.3,"carbs":37,"fiber":1}},
            {"amount":50,"per100":{"kcal":140,"protein":12,"fat":10,"carbs":1}}
            """).andExpect(status().isOk())
                .andExpect(jsonPath("$.kcal").value(304))
                .andExpect(jsonPath("$.protein").value(9.75))
                .andExpect(jsonPath("$.fat").value(5.45))
                .andExpect(jsonPath("$.carbs").value(56))
                .andExpect(jsonPath("$.fiber").value(1.5))
                .andExpect(jsonPath("$.iron").doesNotExist());
    }

    @Test
    void ledgerDeniesAccessWhenVerifierIsNotConfigured() throws Exception {
        mvc.perform(get("/internal/v1/meals").header("Authorization", "Bearer " + LedgerAuthFixture.token("test")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void emptyDay() throws Exception {
        request("").andExpect(status().isOk()).andExpect(content().json(
            "{\"kcal\":0,\"protein\":0,\"fat\":0,\"carbs\":0}"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "null",
        "{\"amount\":1,\"per100\":{}}",
        "{\"amount\":-1,\"per100\":{\"kcal\":1,\"protein\":0,\"fat\":0,\"carbs\":0}}",
        "{\"amount\":1,\"per100\":{\"kcal\":-1,\"protein\":0,\"fat\":0,\"carbs\":0}}"
    })
    void invalidInput(String item) throws Exception {
        request(item).andExpect(status().isBadRequest());
    }
}
