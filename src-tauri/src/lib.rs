mod api;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .manage(api::ApiState::default())
    .invoke_handler(tauri::generate_handler![api::api_reply, api::api_ready])
    .setup(|app| {
      if let Err(e) = api::start(app.handle().clone()) {
        eprintln!("Flowcraft agent API disabled: {e}");
      }
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while building Flowcraft")
    .run(|_app, event| {
      if let tauri::RunEvent::Exit = event {
        api::cleanup();
      }
    });
}
