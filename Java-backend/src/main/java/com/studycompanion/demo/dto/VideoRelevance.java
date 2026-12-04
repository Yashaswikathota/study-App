package com.studycompanion.demo.dto;

/**
 * The AI's answer, returned to the Electron app as {"related": true|false}.
 */
public record VideoRelevance(boolean related) {
}
