//! Core backend logic for the Homebrew Manager, decoupled from Tauri so both
//! the desktop/portable Tauri binary (`src-tauri`) and the headless backend
//! daemon (`crates/hm-backend`) share the exact same implementation.

pub mod acp_agent;
pub mod agent_runs;
pub mod agent_tools;
pub mod app_update;
pub mod brew_refresh;
pub mod brew_update;
pub mod config;
pub mod data_folder;
pub mod deploy_scripts;
pub mod deployed_copy;
pub mod foundry;
pub mod image_sources;
pub mod intake_agent;
pub mod intake_overlay;
pub mod item_prices;
pub mod list_sync;
pub mod migrations;
pub mod model_api;
pub mod modules;
pub mod new_sources;
pub mod patch_ops;
pub mod patch_runner;
pub mod pipeline;
pub mod preflight;
pub mod process;
pub mod publish;
pub mod published_guides;
pub mod repo_plan;
pub mod repos;
pub mod rpc;
pub mod run_history;
pub mod runtime;
pub mod schema_ref;
pub mod script_names;
pub mod server;
pub mod setup;
pub mod shops;
pub mod site_browser;
pub mod site_icons;
pub mod supported;
#[doc(hidden)]
pub mod test_util;
pub mod upstream;
