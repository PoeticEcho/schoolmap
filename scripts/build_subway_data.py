"""Build the station and numbered-exit snapshots from the upstream data files."""

import argparse
from collections import defaultdict
import json
import math
from pathlib import Path
import re

from openpyxl import load_workbook


def station_key(name):
    return re.sub(r"\s+", "", re.sub(r"\([^)]*\)", "", name)).removesuffix("역")


def distance(lon, lat, other_lon, other_lat):
    x = (lon - other_lon) * math.cos(math.radians(lat))
    return 111195 * math.hypot(x, lat - other_lat)


def station_rows(path):
    rows = load_workbook(path, read_only=True, data_only=True).active.values
    next(rows)
    for number, name, line_id, line, *details in rows:
        if name and line:
            lat, lon, _, address = details[5:9]
            yield str(number), name.strip(), line_id, " ".join(line.split()), float(lon), float(lat), address


def read_stations(path):
    stations = []
    by_name = defaultdict(list)
    for number, name, line_id, line, lon, lat, address in station_rows(path):
        key = station_key(name)
        same_place = [s for s in by_name[key] if distance(lon, lat, s["lon"], s["lat"]) <= 420]
        if same_place:
            station = min(same_place, key=lambda s: distance(lon, lat, s["lon"], s["lat"]))
            station["aliases"] = sorted(set([*station["aliases"],name]))
            if line not in station["lines"]:
                station["lines"].append(line)
            continue
        tokens = str(address or "").split()
        province = re.match(r"^(서울|인천|대구|부산|광주|대전|울산|경기|충남|충북|강원|경북|경남|전북|전남|세종|경상북도|경상남도|충청북도|충청남도|전라북도|전라남도)", tokens[0]) if tokens else None
        local_line = re.match(r"^(서울|인천|대구|부산|광주|대전|울산)", line)
        if province:
            region = " ".join([province[0], *tokens[1:2]] if len(tokens)>1 and re.search(r"[시군구]$",tokens[1]) else [province[0]])
        elif tokens and tokens[0].endswith("시"):
            region = tokens[0]
        elif local_line:
            region = " ".join([local_line[0],*tokens[:1]] if tokens and re.search(r"[시군구]$",tokens[0]) else [local_line[0]])
        else:
            region = tokens[0] if tokens and re.search(r"[시군구]$",tokens[0]) else ""
        station = {
            "id": f"{line_id}-{number}", "name": key+"역", "aliases": [name] if name != key else [],
            "region": region, "lines": [line], "lon": round(lon,6), "lat": round(lat,6), "exits": []
        }
        by_name[key].append(station)
        stations.append(station)
    return stations, by_name


def best_station(stations, named, key, lon, lat, named_limit, fallback_limit):
    def meters(station):
        return distance(lon,lat,station["lon"],station["lat"])
    if key in named:
        match = min(named[key],key=meters)
        if meters(match)<=named_limit:
            return match
    near = sorted((s for s in stations if abs(s["lat"]-lat)<.004 and abs(s["lon"]-lon)<.004),key=meters)
    if not near or meters(near[0])>fallback_limit:
        return None
    if len(near)>1 and meters(near[1])-meters(near[0])<65:
        return None
    return near[0]


def load_mois(paths, stations, named):
    unmatched = defaultdict(int)
    aliases = {"토성동역":"토성", "범일동역":"범일", "부산역역":"부산", "학동·증심사입구":"학동"}
    for path in paths:
        for feature in json.loads(path.read_text())["features"]:
            prop = feature["properties"]
            if not feature["geometry"] or prop["entrc_no"]<=0:
                continue
            name=prop["stn_nm"].removeprefix("도시철도")
            number=str(prop["entrc_no"])
            lon,lat=feature["geometry"]["coordinates"]
            key = aliases.get(name,station_key(name))
            station = best_station(stations,named,key,lon,lat,800,150)
            if station is None:
                unmatched[name]+=1
                continue
            if name != station["name"] and name not in station["aliases"]:
                station["aliases"].append(name)
            row=[number,round(lon,6),round(lat,6)]
            if not any(number==n and distance(lon,lat,x,y)<35 for n,x,y in station["exits"]):
                station["exits"].append(row)
    return dict(unmatched)


def load_osm(path, stations, named):
    supplements = defaultdict(list)
    for node in json.loads(path.read_text())["elements"]:
        tags = node["tags"]
        if tags.get("access") in ("private","no") or tags.get("railway")!="subway_entrance":
            continue
        number = tags["ref"].strip()
        if not re.fullmatch(r"[1-9]\d?(?:-\d{1,2})?",number):
            continue
        label = tags.get("description:ko") or tags.get("description") or tags.get("name:ko") or tags.get("name") or ""
        match = re.search(r"^(.+?)역\s*\d",label)
        key = station_key(match[1]) if match else ""
        lon,lat=node["lon"],node["lat"]
        station = best_station(stations,named,key,lon,lat,750,125 if not key else 0)
        if station is None or (not key and station["exits"]):
            continue
        is_near_same_number = any(
            number==n and distance(lon,lat,x,y)<180 for n,x,y in station["exits"])
        is_subnumber = any(
            "-" in number and n==number.replace("-","") and distance(lon,lat,x,y)<55
            for n,x,y in station["exits"])
        if is_near_same_number and not is_subnumber:
            continue
        entries = supplements[station["id"]]
        if not any(number==n and distance(lon,lat,x,y)<35 for n,x,y in entries):
            entries.append([number,round(lon,6),round(lat,6)])
    return supplements


def write_js(path,name,data):
    path.write_text("const "+name+" = "+json.dumps(data,ensure_ascii=False,separators=(",",":"))+";\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kric",type=Path)
    parser.add_argument("osm",type=Path)
    parser.add_argument("mois",nargs="+",type=Path)
    parser.add_argument("--output",type=Path,default=Path("dist"))
    args=parser.parse_args()
    stations,named=read_stations(args.kric)
    unmatched=load_mois(args.mois,stations,named)
    supplements=load_osm(args.osm,stations,named)
    stations.sort(key=lambda s:(s["name"],s["region"],s["id"]))
    if len({s["id"] for s in stations})!=len(stations):
        raise ValueError("Duplicate station IDs")
    write_js(args.output/"subway-data.js","subwayStations",stations)
    write_js(args.output/"subway-osm-exits.js","subwayOsmExits",supplements)
    print(f"{len(stations)} stations, {sum(len(s['exits']) for s in stations)} address-data exits, "
          f"{sum(map(len,supplements.values()))} OSM supplemental exits")
    print("Unmatched address-data groups:",unmatched)


if __name__=="__main__":
    main()
