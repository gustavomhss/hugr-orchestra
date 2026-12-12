//! Convert the options object's environment using the property handles returned by N-API.

use hugr_omni::Command;
use napi::bindgen_prelude::{Either, FromNapiValue, JsObjectValue, JsString, JsValue, Object};
use napi::{Env, ValueType};

use super::Js;
use crate::error;

pub(super) fn apply(env: &Env, cmd: &mut Command, vars: &Object<'_>) -> napi::Result<()> {
    let keys = vars.get_property_names()?;
    for index in 0..keys.get_array_length()? {
        let key = keys.get_element::<JsString>(index)?;
        // SAFETY: `keys` comes from `vars` in this N-API environment. The same String conversion
        // used by Object::keys checks the key's type and takes ownership of the resulting buffer.
        let name = unsafe { String::from_napi_value(env.raw(), key.raw()) }?;
        // An unpaired surrogate becomes U+FFFD during UTF-8 conversion. Preserve the existing lookup
        // by the converted spelling in that case.
        let value = if name.contains('\u{fffd}') {
            vars.get::<Js<String>>(&name)?
        } else {
            Some(vars.get_property_unchecked::<_, Js<String>>(key)?)
        };
        match value {
            Some(Either::A(text)) => _ = cmd.env(name, text),
            Some(Either::B(other)) => match other.get_type() {
                Ok(ValueType::Null) => _ = cmd.env_remove(name),
                Ok(ValueType::Undefined) => {}
                _ => {
                    return Err(error::refused(
                        env,
                        &format!("env.{name}"),
                        &other,
                        "a string, or null to remove it",
                    ));
                }
            },
            None => {}
        }
    }
    Ok(())
}
