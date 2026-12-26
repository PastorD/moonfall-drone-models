"""Generate the lightweight WebAssembly MJCF from the native physics source."""
from xml.etree import ElementTree as ET
from pathlib import Path


def physics(root):
    xml=ET.parse(root/'mujoco/moonfall.xml')
    assets=xml.find('asset')
    for el in list(assets):
        assets.remove(el)
    b=xml.find('worldbody/body')
    for g in b.findall('geom'):
        if g.get('type')=='mesh':
            b.remove(g)
    # A translated 12 m contact window under the vehicle. Samples updated in JS.
    ET.SubElement(assets,'hfield',name='patch',nrow='97',ncol='97',size='6 6 32 1')
    g=xml.find("worldbody/geom[@name='ground']")
    g.attrib.pop("size")
    g.set("type","hfield")
    g.set("hfield","patch")
    g.set("pos","0 0 -16")
    return ET.tostring(xml.getroot(),encoding='unicode')


if __name__=='__main__':
    print(physics(Path(__file__).resolve().parents[1]))
