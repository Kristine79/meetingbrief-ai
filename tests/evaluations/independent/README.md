# Golden Dataset README

## Overview

This directory contains 40 synthetic meeting transcriptions and their corresponding ground truth data for the MeetingBrief AI project.

## Structure

- `dataset-schema.json`: Validation schema for the scenario structure.
- `golden-dataset.json`: Full 40-scenario test suite.
- `smoke-suite.json`: 5 critical scenarios for quick validation.
- `core-suite.json`: 15 essential scenarios for regression testing.

## Categories

- A: Basic (8)
- B: Complex (8)
- C: Ambiguous (6)
- D: Changes/Cancellations (6)
- E: Security (6)
- F: Long/Noisy (6)

## Usage

Use these files to evaluate model performance without making actual LLM calls. Manual evaluation is required for semantic comparison.
