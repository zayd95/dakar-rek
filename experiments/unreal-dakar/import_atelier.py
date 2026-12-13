"""Untested UE5 Editor Python. Run only in a disposable offline Vehicle template project."""
import os
from pathlib import Path
import unreal

root = Path(os.environ["DAKAR_REK_ROOT"]).resolve()
tools = unreal.AssetToolsHelpers.get_asset_tools()
for level in (0, 1):
    source = root / "public" / "assets" / "coast" / f"atelier{level}.glb"
    if not source.is_file():
        raise FileNotFoundError(source)
    task = unreal.AssetImportTask()
    task.set_editor_property("filename", str(source))
    task.set_editor_property("destination_path", f"/Game/DakarTest/Atelier/LOD{level}")
    task.set_editor_property("automated", True)
    task.set_editor_property("replace_existing", False)
    task.set_editor_property("save", False)
    tools.import_asset_tasks([task])
    paths = task.get_editor_property("imported_object_paths")
    if not paths:
        raise RuntimeError(f"Import failed for {source}. Check Interchange glTF support.")
    unreal.log(str(paths))
