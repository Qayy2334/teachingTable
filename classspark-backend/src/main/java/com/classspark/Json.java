package com.classspark;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;
import java.util.*;

public final class Json {
    static final JsonMapper MAPPER = JsonMapper.builder().build();
    public static ObjectNode object() { return MAPPER.createObjectNode(); }
    public static ArrayNode array() { return MAPPER.createArrayNode(); }
    public static ObjectNode parse(String value) { return (ObjectNode) MAPPER.readTree(value); }
    public static String write(JsonNode value) { return MAPPER.writeValueAsString(value); }
    public static String text(JsonNode value, String key) { return value.path(key).asText(""); }
    public static String required(JsonNode value, String key, int max) {
        JsonNode field = value.path(key);
        if (!field.isString() || field.asText().isBlank() || field.asText().length() > max) throw ApiException.bad("字段不正确：" + key);
        return field.asText().trim();
    }
    public static String id(JsonNode value, String key) {
        String id = required(value, key, 80);
        if (!id.matches("[a-zA-Z0-9_-]+")) throw ApiException.bad("标识不正确：" + key);
        return id;
    }
    public static ArrayNode list(JsonNode value, String key, int max) {
        JsonNode array = value.path(key);
        if (!array.isArray() || array.size() > max) throw ApiException.bad("列表不正确或超出上限：" + key);
        return (ArrayNode) array;
    }
    public static int integer(JsonNode value, String key, int min, int max) {
        JsonNode field = value.path(key);
        if (!field.isIntegralNumber() || !field.canConvertToInt() || field.asInt() < min || field.asInt() > max) throw ApiException.bad("数值不正确：" + key);
        return field.asInt();
    }
    public static String uuid() { return UUID.randomUUID().toString(); }
    private Json() {}
}
